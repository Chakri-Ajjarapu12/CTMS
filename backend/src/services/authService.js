const crypto = require('crypto');
const { pool, query } = require('../config/database');
const env = require('../config/env');
const logger = require('../utils/logger');
const { hashPassword, verifyPassword } = require('../utils/passwordUtils');
const {
  generateOpaqueToken,
  hashToken,
  signAccessToken,
  getRefreshTokenExpiryDate,
} = require('../utils/tokenUtils');
const { sendVerificationEmail, sendPasswordResetEmail } = require('./emailService');
const { logAudit } = require('./auditService');

const PUBLIC_REGISTRATION_ROLES = new Set(['STUDENT', 'STAFF']);

function createHttpError(statusCode, message, errors = []) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.errors = errors;
  return error;
}

/**
 * Maps a database user + profile join row into a safe API payload.
 * Never includes password_hash or token fields.
 */
function sanitizeUser(row) {
  const user = {
    id: row.id,
    full_name: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role_name,
    profile_image: row.profile_image,
    is_active: row.is_active,
    account_status: row.account_status || (row.is_active ? 'ACTIVE' : 'DEACTIVATED'),
    is_verified: row.is_verified,
    created_at: row.created_at,
  };

  if (row.role_name === 'STUDENT' && row.student_registration_number) {
    user.profile = {
      student_registration_number: row.student_registration_number,
      department: row.student_department,
      academic_year: row.academic_year,
      semester: row.semester,
      section: row.section,
    };
  } else if (row.role_name === 'STAFF' && row.employee_id) {
    user.profile = {
      employee_id: row.employee_id,
      department: row.staff_department,
      designation: row.designation,
    };
  } else if (row.role_name === 'DRIVER' && row.license_number) {
    user.profile = {
      license_number: row.license_number,
      license_expiry_date: row.license_expiry_date,
      experience_years: row.experience_years,
      employment_status: row.employment_status,
    };
  } else {
    user.profile = null;
  }

  return user;
}

const USER_WITH_PROFILE_SELECT = `
  SELECT
    u.id,
    u.full_name,
    u.email,
    u.phone,
    u.password_hash,
    u.profile_image,
    u.is_active,
    u.account_status,
    u.is_verified,
    u.created_at,
    r.role_name,
    sp.student_registration_number,
    sp.department AS student_department,
    sp.academic_year,
    sp.semester,
    sp.section,
    st.employee_id,
    st.department AS staff_department,
    st.designation,
    dp.license_number,
    dp.license_expiry_date,
    dp.experience_years,
    dp.employment_status
  FROM users u
  INNER JOIN roles r ON r.id = u.role_id
  LEFT JOIN student_profiles sp ON sp.user_id = u.id
  LEFT JOIN staff_profiles st ON st.user_id = u.id
  LEFT JOIN driver_profiles dp ON dp.user_id = u.id
`;

/**
 * Registers a STUDENT or STAFF account and its role-specific profile inside a transaction.
 * Rejects public ADMIN and DRIVER registration unconditionally.
 */
async function registerUser(payload) {
  const requestedRole = String(payload.role || '').trim().toUpperCase();

  if (!PUBLIC_REGISTRATION_ROLES.has(requestedRole)) {
    throw createHttpError(
      403,
      'Public registration is only available for Student and Staff accounts.'
    );
  }

  const email = String(payload.email || '').trim().toLowerCase();
  const passwordHash = await hashPassword(payload.password);
  const rawVerificationToken = generateOpaqueToken();
  const verificationTokenHash = hashToken(rawVerificationToken);
  const verificationExpiresAt = new Date(
    Date.now() + env.auth.emailVerificationTtlHours * 60 * 60 * 1000
  );

  const client = await pool.connect();
  let createdUserId;

  try {
    await client.query('BEGIN');

    const roleRes = await client.query('SELECT id FROM roles WHERE role_name = $1', [
      requestedRole,
    ]);
    if (roleRes.rowCount === 0) {
      throw createHttpError(500, 'Requested role is not configured in the database.');
    }
    const roleId = roleRes.rows[0].id;

    const userRes = await client.query(
      `
      INSERT INTO users (role_id, full_name, email, phone, password_hash, is_active, is_verified)
      VALUES ($1, $2, $3, $4, $5, TRUE, FALSE)
      RETURNING id
      `,
      [roleId, payload.full_name.trim(), email, payload.phone.trim(), passwordHash]
    );
    createdUserId = userRes.rows[0].id;

    if (requestedRole === 'STUDENT') {
      await client.query(
        `
        INSERT INTO student_profiles (
          user_id, student_registration_number, department, academic_year, semester, section
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        `,
        [
          createdUserId,
          payload.student_registration_number.trim(),
          payload.department.trim(),
          payload.academic_year.trim(),
          Number(payload.semester),
          payload.section.trim(),
        ]
      );
    } else if (requestedRole === 'STAFF') {
      await client.query(
        `
        INSERT INTO staff_profiles (user_id, employee_id, department, designation)
        VALUES ($1, $2, $3, $4)
        `,
        [
          createdUserId,
          payload.employee_id.trim(),
          payload.department.trim(),
          payload.designation.trim(),
        ]
      );
    }

    await client.query(
      `
      INSERT INTO email_verification_tokens (user_id, token_hash, expires_at)
      VALUES ($1, $2, $3)
      `,
      [createdUserId, verificationTokenHash, verificationExpiresAt]
    );

    const profileRes = await client.query(`${USER_WITH_PROFILE_SELECT} WHERE u.id = $1`, [
      createdUserId,
    ]);

    await client.query('COMMIT');

    const safeUser = sanitizeUser(profileRes.rows[0]);
    const emailResult = await sendVerificationEmail({
      to: safeUser.email,
      fullName: safeUser.full_name,
      rawToken: rawVerificationToken,
    });

    return {
      user: safeUser,
      verificationEmailSent: emailResult.sent,
      smtpConfigured: emailResult.configured,
    };
  } catch (error) {
    await client.query('ROLLBACK');

    // Return a generic conflict message so callers cannot enumerate whether an email already exists.
    if (error.code === '23505') {
      throw createHttpError(
        409,
        'Unable to complete registration with the provided details. Please verify your information or sign in.'
      );
    }

    throw error;
  } finally {
    client.release();
  }
}

/**
 * Authenticates a user by email & password, issues a short-lived JWT access token,
 * and stores a hashed opaque refresh token inside a new session family.
 */
async function loginUser({ email, password, rememberMe = false }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();

  const res = await query(`${USER_WITH_PROFILE_SELECT} WHERE LOWER(u.email) = $1 LIMIT 1`, [
    normalizedEmail,
  ]);
  const row = res.rows[0] || null;

  const passwordValid = await verifyPassword(password, row ? row.password_hash : null);
  if (!row || !passwordValid) {
    await logAudit({
      userId: row?.id || null,
      action: 'LOGIN_FAILED',
      entityType: 'AUTH',
      entityId: row?.id || normalizedEmail,
      metadata: { reason: 'INVALID_CREDENTIALS' },
    });
    throw createHttpError(401, 'Invalid email or password.');
  }

  if (row.account_status === 'SUSPENDED') {
    await logAudit({
      userId: row.id,
      action: 'LOGIN_BLOCKED',
      entityType: 'AUTH',
      entityId: row.id,
      metadata: { reason: 'ACCOUNT_SUSPENDED' },
    });
    throw createHttpError(403, 'Your account has been suspended. Contact the transport administrator.');
  }

  if (!row.is_active || (row.account_status && row.account_status !== 'ACTIVE')) {
    await logAudit({
      userId: row.id,
      action: 'LOGIN_BLOCKED',
      entityType: 'AUTH',
      entityId: row.id,
      metadata: { reason: 'ACCOUNT_INACTIVE' },
    });
    throw createHttpError(403, 'Your account has been deactivated. Contact the transport office.');
  }

  if (env.auth.requireEmailVerification && !row.is_verified) {
    throw createHttpError(
      403,
      'Please verify your email address before signing in. You can request a new verification link.'
    );
  }

  const familyId = crypto.randomUUID();
  const rawRefreshToken = generateOpaqueToken();
  const refreshTokenHash = hashToken(rawRefreshToken);
  const expiresAt = getRefreshTokenExpiryDate(Boolean(rememberMe));

  await query(
    `
    INSERT INTO refresh_tokens (user_id, family_id, token_hash, remember_me, expires_at)
    VALUES ($1, $2, $3, $4, $5)
    `,
    [row.id, familyId, refreshTokenHash, Boolean(rememberMe), expiresAt]
  );

  await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [row.id]).catch(() => {});
  await logAudit({
    userId: row.id,
    action: 'LOGIN_SUCCESS',
    entityType: 'AUTH',
    entityId: row.id,
    metadata: { role: row.role_name },
  });

  const accessToken = signAccessToken({ userId: row.id, role: row.role_name });

  return {
    accessToken,
    refreshToken: rawRefreshToken,
    refreshExpiresAt: expiresAt,
    rememberMe: Boolean(rememberMe),
    user: sanitizeUser(row),
  };
}

/**
 * Rotates a refresh token atomically inside a transaction.
 * If a previously revoked token is reused, revokes the entire session family immediately.
 */
async function refreshSession(rawRefreshToken) {
  if (!rawRefreshToken) {
    throw createHttpError(401, 'Authentication session not found. Please sign in.');
  }

  const tokenHash = hashToken(rawRefreshToken);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const tokenRes = await client.query(
      `
      SELECT id, user_id, family_id, remember_me, expires_at, revoked_at
      FROM refresh_tokens
      WHERE token_hash = $1
      FOR UPDATE
      `,
      [tokenHash]
    );

    if (tokenRes.rowCount === 0) {
      await client.query('COMMIT');
      throw createHttpError(401, 'Invalid session. Please sign in again.');
    }

    const storedToken = tokenRes.rows[0];

    // Reuse detection: revoked token presented again -> revoke entire session family.
    if (storedToken.revoked_at !== null) {
      await client.query(
        `
        UPDATE refresh_tokens
        SET revoked_at = NOW()
        WHERE family_id = $1 AND revoked_at IS NULL
        `,
        [storedToken.family_id]
      );
      await client.query('COMMIT');

      logger.warn('Refresh token reuse detected. Revoked entire session family.', {
        userId: storedToken.user_id,
        familyId: storedToken.family_id,
      });

      throw createHttpError(401, 'Session invalidated for security reasons. Please sign in again.');
    }

    // Expired refresh token check.
    if (new Date(storedToken.expires_at).getTime() <= Date.now()) {
      await client.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1', [
        storedToken.id,
      ]);
      await client.query('COMMIT');
      throw createHttpError(401, 'Your session has expired. Please sign in again.');
    }

    const userRes = await client.query(`${USER_WITH_PROFILE_SELECT} WHERE u.id = $1 LIMIT 1`, [
      storedToken.user_id,
    ]);
    const userRow = userRes.rows[0];

    if (!userRow || !userRow.is_active || (userRow.account_status && userRow.account_status !== 'ACTIVE')) {
      await client.query(
        'UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = $1 AND revoked_at IS NULL',
        [storedToken.family_id]
      );
      await client.query('COMMIT');
      throw createHttpError(403, 'Account is inactive, suspended, or unavailable.');
    }

    // Issue replacement refresh token in the same session family.
    const newRawRefreshToken = generateOpaqueToken();
    const newTokenHash = hashToken(newRawRefreshToken);
    const newExpiresAt = getRefreshTokenExpiryDate(Boolean(storedToken.remember_me));

    const insertedToken = await client.query(
      `
      INSERT INTO refresh_tokens (user_id, family_id, token_hash, remember_me, expires_at)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id
      `,
      [
        storedToken.user_id,
        storedToken.family_id,
        newTokenHash,
        Boolean(storedToken.remember_me),
        newExpiresAt,
      ]
    );

    await client.query(
      `
      UPDATE refresh_tokens
      SET revoked_at = NOW(), replaced_by_token_id = $2
      WHERE id = $1
      `,
      [storedToken.id, insertedToken.rows[0].id]
    );

    await client.query('COMMIT');

    const accessToken = signAccessToken({ userId: userRow.id, role: userRow.role_name });

    return {
      accessToken,
      refreshToken: newRawRefreshToken,
      refreshExpiresAt: newExpiresAt,
      rememberMe: Boolean(storedToken.remember_me),
      user: sanitizeUser(userRow),
    };
  } catch (error) {
    if (error.statusCode) {
      throw error;
    }
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Revokes the current session family associated with the supplied refresh token.
 */
async function logoutSession(rawRefreshToken) {
  if (!rawRefreshToken) {
    return;
  }

  const tokenHash = hashToken(rawRefreshToken);
  const res = await query('SELECT user_id, family_id FROM refresh_tokens WHERE token_hash = $1 LIMIT 1', [
    tokenHash,
  ]);

  if (res.rowCount > 0) {
    await query(
      `
      UPDATE refresh_tokens
      SET revoked_at = NOW()
      WHERE family_id = $1 AND revoked_at IS NULL
      `,
      [res.rows[0].family_id]
    );
    await logAudit({
      userId: res.rows[0].user_id,
      action: 'LOGOUT',
      entityType: 'AUTH',
      entityId: res.rows[0].user_id,
    });
  }
}

/**
 * Fetches the latest authenticated user record and role-specific profile from PostgreSQL.
 */
async function getCurrentUser(userId) {
  const res = await query(`${USER_WITH_PROFILE_SELECT} WHERE u.id = $1 LIMIT 1`, [userId]);
  if (res.rowCount === 0) {
    throw createHttpError(404, 'User account not found.');
  }

  const row = res.rows[0];
  if (row.account_status === 'SUSPENDED') {
    throw createHttpError(403, 'Account has been suspended.');
  }
  if (!row.is_active || (row.account_status && row.account_status !== 'ACTIVE')) {
    throw createHttpError(403, 'Account has been deactivated.');
  }

  return sanitizeUser(row);
}

/**
 * Initiates password reset using a single-use hashed token.
 * Always completes without revealing whether the email exists.
 */
async function requestPasswordReset(email) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const userRes = await query(
    'SELECT id, full_name, email, is_active, account_status FROM users WHERE LOWER(email) = $1 LIMIT 1',
    [normalizedEmail]
  );

  if (
    userRes.rowCount === 0 ||
    !userRes.rows[0].is_active ||
    (userRes.rows[0].account_status && userRes.rows[0].account_status !== 'ACTIVE')
  ) {
    return { emailSent: false, processed: true };
  }

  const user = userRes.rows[0];
  const rawToken = generateOpaqueToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + env.auth.resetTokenTtlMinutes * 60 * 1000);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Invalidate any previous unused reset tokens for this user.
    await client.query(
      'UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL',
      [user.id]
    );
    await client.query(
      `
      INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
      VALUES ($1, $2, $3)
      `,
      [user.id, tokenHash, expiresAt]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  const emailResult = await sendPasswordResetEmail({
    to: user.email,
    fullName: user.full_name,
    rawToken,
  });

  return {
    emailSent: emailResult.sent,
    configured: emailResult.configured,
    processed: true,
  };
}

/**
 * Validates a reset token, updates password hash, marks token used, and revokes all refresh sessions.
 */
async function resetPassword({ token, password }) {
  const tokenHash = hashToken(token);
  const newPasswordHash = await hashPassword(password);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const tokenRes = await client.query(
      `
      SELECT id, user_id, expires_at, used_at
      FROM password_reset_tokens
      WHERE token_hash = $1
      FOR UPDATE
      `,
      [tokenHash]
    );

    if (tokenRes.rowCount === 0) {
      throw createHttpError(400, 'Invalid or expired password reset link.');
    }

    const record = tokenRes.rows[0];
    if (record.used_at !== null || new Date(record.expires_at).getTime() <= Date.now()) {
      throw createHttpError(400, 'Invalid or expired password reset link.');
    }

    await client.query('UPDATE users SET password_hash = $2 WHERE id = $1', [
      record.user_id,
      newPasswordHash,
    ]);

    await client.query('UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1', [
      record.id,
    ]);

    // Revoke all active refresh sessions so old tokens can no longer be used.
    await client.query(
      'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
      [record.user_id]
    );

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Verifies an email address using a single-use hashed verification token.
 */
async function verifyEmailToken(rawToken) {
  const tokenHash = hashToken(rawToken);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const tokenRes = await client.query(
      `
      SELECT id, user_id, expires_at, used_at
      FROM email_verification_tokens
      WHERE token_hash = $1
      FOR UPDATE
      `,
      [tokenHash]
    );

    if (tokenRes.rowCount === 0) {
      throw createHttpError(400, 'Invalid or expired verification link.');
    }

    const record = tokenRes.rows[0];
    if (record.used_at !== null || new Date(record.expires_at).getTime() <= Date.now()) {
      throw createHttpError(400, 'Invalid or expired verification link.');
    }

    await client.query('UPDATE users SET is_verified = TRUE WHERE id = $1', [record.user_id]);
    await client.query('UPDATE email_verification_tokens SET used_at = NOW() WHERE id = $1', [
      record.id,
    ]);

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Re-issues an email verification token for an unverified account without enumerating emails.
 */
async function resendVerificationEmail(email) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const userRes = await query(
    'SELECT id, full_name, email, is_active, is_verified FROM users WHERE LOWER(email) = $1 LIMIT 1',
    [normalizedEmail]
  );

  if (userRes.rowCount === 0 || !userRes.rows[0].is_active || userRes.rows[0].is_verified) {
    return { emailSent: false, processed: true };
  }

  const user = userRes.rows[0];
  const rawToken = generateOpaqueToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + env.auth.emailVerificationTtlHours * 60 * 60 * 1000);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'UPDATE email_verification_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL',
      [user.id]
    );
    await client.query(
      `
      INSERT INTO email_verification_tokens (user_id, token_hash, expires_at)
      VALUES ($1, $2, $3)
      `,
      [user.id, tokenHash, expiresAt]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  const emailResult = await sendVerificationEmail({
    to: user.email,
    fullName: user.full_name,
    rawToken,
  });

  return {
    emailSent: emailResult.sent,
    configured: emailResult.configured,
    processed: true,
  };
}

module.exports = {
  registerUser,
  loginUser,
  refreshSession,
  logoutSession,
  getCurrentUser,
  requestPasswordReset,
  resetPassword,
  verifyEmailToken,
  resendVerificationEmail,
};
