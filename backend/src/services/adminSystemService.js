const { pool, query } = require('../config/database');
const env = require('../config/env');
const { logAudit } = require('./auditService');
const { generateOpaqueToken, hashToken } = require('../utils/tokenUtils');
const { sendPasswordResetEmail } = require('./emailService');

function httpError(statusCode, message, errors = []) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.errors = errors;
  return err;
}

const ROLE_PERMISSIONS_MATRIX = {
  ADMIN: [
    'Manage vehicles, drivers, routes, stops, schedules, and trips',
    'Review, approve, reject, and waitlist transport applications',
    'Manage passenger allocations and issue/suspend/revoke/verify passes',
    'Monitor live fleet tracking, history, and configure GPS thresholds',
    'Publish announcements, view operational issues, and export all reports',
    'Administer user accounts, system settings, audit logs, and backups',
  ],
  STUDENT: [
    'View own student profile, schedules, and active campus bus routes',
    'Apply for transport, track application status, and apply for renewal',
    'View and download own digital QR transport pass and request stop/route changes',
    'Track assigned active bus live location and ETA only',
    'View own attendance history and configure personal notification preferences',
  ],
  STAFF: [
    'View own staff profile, schedules, and active campus bus routes',
    'Apply for staff transport, request institutional vehicles, and manage renewals',
    'View and download own digital QR transport pass and request stop/route changes',
    'Track assigned active bus live location and ETA only',
    'View own attendance history and configure personal notification preferences',
  ],
  DRIVER: [
    'View own driver profile, assigned schedules, and assigned trips',
    'Start, pause/resume, and end live GPS tracking on assigned trips only',
    'View trip passenger roster, scan QR passes, and record/correct trip attendance',
    'Report delays and operational issues on assigned trips',
    'Configure driver notification preferences',
  ],
};

async function listUsers({ search, role, status, page = 1, limit = 20 } = {}) {
  const values = [];
  const where = [];
  if (role) {
    values.push(String(role).toUpperCase());
    where.push(`r.role_name = $${values.length}`);
  }
  if (status) {
    values.push(String(status).toUpperCase());
    where.push(`u.account_status = $${values.length}`);
  }
  if (search) {
    values.push(`%${search.trim()}%`);
    where.push(`(
      u.full_name ILIKE $${values.length}
      OR u.email ILIKE $${values.length}
      OR u.phone ILIKE $${values.length}
      OR sp.student_registration_number ILIKE $${values.length}
      OR st.employee_id ILIKE $${values.length}
      OR dp.employee_id ILIKE $${values.length}
    )`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRes = await query(
    `SELECT COUNT(*)::INTEGER AS total
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     LEFT JOIN staff_profiles st ON st.user_id = u.id
     LEFT JOIN driver_profiles dp ON dp.user_id = u.id
     ${whereSql}`,
    values
  );

  values.push(limit, (page - 1) * limit);
  const listRes = await query(
    `SELECT u.id, u.full_name, u.email, u.phone, u.is_active, u.is_verified,
            u.account_status, u.last_login_at, u.suspended_at, u.suspension_reason, u.created_at,
            r.role_name AS role,
            COALESCE(sp.student_registration_number, st.employee_id, dp.employee_id) AS institutional_id,
            COALESCE(sp.department, st.department, dp.department) AS department
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     LEFT JOIN staff_profiles st ON st.user_id = u.id
     LEFT JOIN driver_profiles dp ON dp.user_id = u.id
     ${whereSql}
     ORDER BY u.created_at DESC
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );

  return {
    items: listRes.rows,
    pagination: {
      page,
      limit,
      total: countRes.rows[0].total,
      total_pages: Math.ceil(countRes.rows[0].total / limit),
    },
  };
}

async function getUserDetail(userId) {
  const res = await query(
    `SELECT u.id, u.full_name, u.email, u.phone, u.is_active, u.is_verified,
            u.account_status, u.last_login_at, u.suspended_at, u.suspension_reason, u.created_at, u.updated_at,
            r.role_name AS role,
            sp.student_registration_number, sp.department AS student_department, sp.academic_year, sp.semester, sp.section,
            st.employee_id AS staff_employee_id, st.department AS staff_department, st.designation,
            dp.employee_id AS driver_employee_id, dp.license_number, dp.license_expiry_date, dp.employment_status
     FROM users u
     JOIN roles r ON r.id = u.role_id
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     LEFT JOIN staff_profiles st ON st.user_id = u.id
     LEFT JOIN driver_profiles dp ON dp.user_id = u.id
     WHERE u.id = $1 LIMIT 1`,
    [userId]
  );
  if (!res.rowCount) throw httpError(404, 'User not found.');
  return res.rows[0];
}

async function updateUserAccountStatus(targetUserId, { account_status, reason }, adminId, correlationId) {
  const nextStatus = String(account_status || '').toUpperCase();
  if (!['ACTIVE', 'SUSPENDED', 'DEACTIVATED'].includes(nextStatus)) {
    throw httpError(400, 'Invalid account status. Use ACTIVE, SUSPENDED, or DEACTIVATED.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const userRes = await client.query(
      `SELECT u.id, u.account_status, u.is_active, r.role_name
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.id = $1 FOR UPDATE OF u`,
      [targetUserId]
    );
    if (!userRes.rowCount) throw httpError(404, 'User account not found.');
    const target = userRes.rows[0];

    if (target.id === adminId && nextStatus !== 'ACTIVE') {
      throw httpError(409, 'You cannot suspend or deactivate your own administrator account.');
    }

    if (target.role_name === 'ADMIN' && nextStatus !== 'ACTIVE') {
      const otherAdmins = await client.query(
        `SELECT COUNT(*)::INTEGER AS c
         FROM users u JOIN roles r ON r.id = u.role_id
         WHERE r.role_name = 'ADMIN' AND u.is_active = TRUE AND u.id <> $1`,
        [targetUserId]
      );
      if (otherAdmins.rows[0].c === 0) {
        throw httpError(409, 'Cannot remove the last active administrator account.');
      }
    }

    const isActive = nextStatus === 'ACTIVE';
    await client.query(
      `UPDATE users SET
        account_status = $1::varchar,
        is_active = $2,
        suspended_at = CASE WHEN $1::varchar = 'SUSPENDED'::varchar THEN NOW() WHEN $1::varchar = 'ACTIVE'::varchar THEN NULL ELSE suspended_at END,
        suspension_reason = CASE WHEN $1::varchar IN ('SUSPENDED'::varchar, 'DEACTIVATED'::varchar) THEN $3 ELSE NULL END,
        updated_at = NOW()
       WHERE id = $4`,
      [nextStatus, isActive, reason?.trim() || null, targetUserId]
    );

    if (!isActive) {
      await client.query(
        `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
        [targetUserId]
      );
    }

    await logAudit(
      {
        userId: adminId,
        action: 'UPDATE_USER_STATUS',
        entityType: 'USER',
        entityId: targetUserId,
        oldValues: { account_status: target.account_status, is_active: target.is_active },
        newValues: { account_status: nextStatus, is_active: isActive, reason: reason || null },
        correlationId,
      },
      client
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return getUserDetail(targetUserId);
}

async function triggerUserPasswordReset(targetUserId, adminId, correlationId) {
  const user = await getUserDetail(targetUserId);
  const rawToken = generateOpaqueToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + env.auth.resetTokenTtlMinutes * 60 * 1000);

  await query(
    `UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL`,
    [targetUserId]
  );
  await query(
    `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [targetUserId, tokenHash, expiresAt]
  );
  await query(
    `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
    [targetUserId]
  );

  const emailRes = await sendPasswordResetEmail({
    to: user.email,
    fullName: user.full_name,
    rawToken,
  });

  await logAudit({
    userId: adminId,
    action: 'ADMIN_PASSWORD_RESET_ISSUED',
    entityType: 'USER',
    entityId: targetUserId,
    correlationId,
    metadata: { email_sent: emailRes.sent },
  });

  return { email_sent: emailRes.sent, smtp_configured: emailRes.configured };
}

async function getRolesWithPermissions() {
  const res = await query(`
    SELECT r.id, r.role_name, r.description,
           COUNT(u.id)::INTEGER AS total_users,
           COUNT(u.id) FILTER (WHERE u.is_active = TRUE)::INTEGER AS active_users
    FROM roles r
    LEFT JOIN users u ON u.role_id = r.id
    GROUP BY r.id, r.role_name, r.description
    ORDER BY r.id ASC
  `);
  return res.rows.map((row) => ({
    ...row,
    permissions: ROLE_PERMISSIONS_MATRIX[row.role_name] || [],
  }));
}

async function getSystemSettings() {
  const [sysRes, trkRes] = await Promise.all([
    query(`SELECT * FROM system_settings WHERE id = 1 LIMIT 1`),
    query(`SELECT update_interval_seconds, stale_threshold_seconds, retention_days FROM tracking_settings WHERE id = 1 LIMIT 1`),
  ]);
  const sys = sysRes.rows[0] || {};
  const trk = trkRes.rows[0] || {};
  return {
    ...sys,
    gps_update_interval_seconds: trk.update_interval_seconds ?? 8,
    gps_stale_threshold_seconds: trk.stale_threshold_seconds ?? 60,
    gps_retention_days: trk.retention_days ?? 30,
  };
}

function validateSystemSettings(body) {
  const errors = [];
  const checkInt = (val, min, max, field) => {
    if (val === undefined) return;
    const n = Number(val);
    if (!Number.isInteger(n) || n < min || n > max) {
      errors.push({ field, message: `${field} must be an integer between ${min} and ${max}.` });
    }
  };
  if (body.college_name !== undefined && !String(body.college_name).trim()) {
    errors.push({ field: 'college_name', message: 'College name cannot be empty.' });
  }
  if (body.institution_email !== undefined && !String(body.institution_email).includes('@')) {
    errors.push({ field: 'institution_email', message: 'Enter a valid institution email.' });
  }
  checkInt(body.pass_validity_days, 1, 730, 'pass_validity_days');
  checkInt(body.driver_license_warning_days, 1, 365, 'driver_license_warning_days');
  checkInt(body.vehicle_insurance_warning_days, 1, 365, 'vehicle_insurance_warning_days');
  checkInt(body.default_trip_buffer_minutes, 0, 120, 'default_trip_buffer_minutes');
  checkInt(body.max_allowed_passenger_capacity, 1, 200, 'max_allowed_passenger_capacity');
  checkInt(body.attendance_grace_minutes, 0, 60, 'attendance_grace_minutes');
  checkInt(body.gps_stale_threshold_seconds, 15, 600, 'gps_stale_threshold_seconds');
  if (errors.length) throw httpError(400, 'Invalid system settings.', errors);
}

async function updateSystemSettings(body, adminId, correlationId) {
  validateSystemSettings(body);
  const current = await getSystemSettings();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE system_settings SET
        college_name = COALESCE($1, college_name),
        institution_email = COALESCE($2, institution_email),
        institution_phone = COALESCE($3, institution_phone),
        institution_address = COALESCE($4, institution_address),
        default_timezone = COALESCE($5, default_timezone),
        academic_year = COALESCE($6, academic_year),
        transport_applications_open = COALESCE($7, transport_applications_open),
        pass_validity_days = COALESCE($8, pass_validity_days),
        driver_license_warning_days = COALESCE($9, driver_license_warning_days),
        vehicle_insurance_warning_days = COALESCE($10, vehicle_insurance_warning_days),
        default_trip_buffer_minutes = COALESCE($11, default_trip_buffer_minutes),
        max_allowed_passenger_capacity = COALESCE($12, max_allowed_passenger_capacity),
        attendance_grace_minutes = COALESCE($13, attendance_grace_minutes),
        maintenance_mode = COALESCE($14, maintenance_mode),
        maintenance_message = COALESCE($15, maintenance_message),
        updated_by = $16,
        updated_at = NOW()
       WHERE id = 1`,
      [
        body.college_name?.trim(),
        body.institution_email?.trim(),
        body.institution_phone?.trim(),
        body.institution_address?.trim(),
        body.default_timezone?.trim(),
        body.academic_year?.trim(),
        body.transport_applications_open,
        body.pass_validity_days,
        body.driver_license_warning_days,
        body.vehicle_insurance_warning_days,
        body.default_trip_buffer_minutes,
        body.max_allowed_passenger_capacity,
        body.attendance_grace_minutes,
        body.maintenance_mode,
        body.maintenance_message?.trim(),
        adminId,
      ]
    );

    if (body.gps_stale_threshold_seconds !== undefined) {
      await client.query(
        `UPDATE tracking_settings SET stale_threshold_seconds = $1, updated_by = $2, updated_at = NOW() WHERE id = 1`,
        [Number(body.gps_stale_threshold_seconds), adminId]
      );
    }

    await logAudit(
      {
        userId: adminId,
        action: 'UPDATE_SYSTEM_SETTINGS',
        entityType: 'SYSTEM_SETTINGS',
        entityId: '1',
        oldValues: current,
        newValues: body,
        correlationId,
      },
      client
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return getSystemSettings();
}

async function getSystemNotificationOverview() {
  const [outboxRes, notifRes, tokenRes] = await Promise.all([
    query(`
      SELECT delivery_status, COUNT(*)::INTEGER AS count
      FROM notification_outbox
      GROUP BY delivery_status
    `),
    query(`
      SELECT COUNT(*)::INTEGER AS total,
             COUNT(*) FILTER (WHERE is_read = FALSE)::INTEGER AS unread,
             COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE)::INTEGER AS sent_today
      FROM notifications
    `),
    query(`
      SELECT COUNT(*) FILTER (WHERE is_active = TRUE)::INTEGER AS active_tokens,
             COUNT(*) FILTER (WHERE is_active = FALSE)::INTEGER AS invalidated_tokens
      FROM device_tokens
    `),
  ]);

  return {
    notifications: notifRes.rows[0],
    device_tokens: tokenRes.rows[0],
    outbox_by_status: outboxRes.rows,
    fcm_configured: Boolean((process.env.FCM_SERVER_KEY || '').trim()),
  };
}

async function getSystemHealthOverview() {
  const [dbStats, migRes] = await Promise.all([
    query(`
      SELECT current_database() AS database_name,
             (SELECT COUNT(*)::INTEGER FROM users) AS total_users,
             (SELECT COUNT(*)::INTEGER FROM vehicles) AS total_vehicles,
             (SELECT COUNT(*)::INTEGER FROM routes) AS total_routes,
             (SELECT COUNT(*)::INTEGER FROM trips) AS total_trips,
             (SELECT COUNT(*)::INTEGER FROM trip_locations) AS total_gps_points,
             (SELECT COUNT(*)::INTEGER FROM audit_logs) AS total_audit_logs
    `),
    query(`SELECT name, run_on FROM pgmigrations ORDER BY id DESC LIMIT 10`),
  ]);

  return {
    status: 'HEALTHY',
    node_env: env.nodeEnv,
    uptime_seconds: Math.floor(process.uptime()),
    database: dbStats.rows[0],
    recent_migrations: migRes.rows,
    integrations: {
      smtp_configured: env.smtp.configured,
      google_maps_server_configured: Boolean((process.env.GOOGLE_MAPS_API_KEY || '').trim()),
      fcm_configured: Boolean((process.env.FCM_SERVER_KEY || '').trim()),
    },
  };
}

async function listBackups() {
  const res = await query(`
    SELECT br.*, u.full_name AS recorded_by_name
    FROM backup_records br
    LEFT JOIN users u ON u.id = br.recorded_by
    ORDER BY br.created_at DESC
    LIMIT 50
  `);
  return res.rows;
}

async function recordBackup(body, adminId, correlationId) {
  if (!body.backup_label?.trim() || !body.storage_location?.trim()) {
    throw httpError(400, 'backup_label and storage_location are required.');
  }
  const res = await query(
    `INSERT INTO backup_records (
      backup_label, backup_type, storage_location, encrypted, status, size_bytes, retention_days, checksum_sha256, notes, recorded_by
    ) VALUES ($1, $2, $3, $4, 'RECORDED', $5, $6, $7, $8, $9)
    RETURNING *`,
    [
      body.backup_label.trim(),
      String(body.backup_type || 'MANUAL').toUpperCase(),
      body.storage_location.trim(),
      body.encrypted !== false,
      body.size_bytes ? Number(body.size_bytes) : null,
      body.retention_days ? Number(body.retention_days) : 30,
      body.checksum_sha256?.trim() || null,
      body.notes?.trim() || null,
      adminId,
    ]
  );

  await logAudit({
    userId: adminId,
    action: 'RECORD_BACKUP_METADATA',
    entityType: 'BACKUP',
    entityId: res.rows[0].id,
    newValues: { backup_label: body.backup_label, backup_type: body.backup_type || 'MANUAL' },
    correlationId,
  });

  return res.rows[0];
}

async function verifyBackup(id, adminId, { status = 'VERIFIED', notes }, correlationId) {
  const nextStatus = String(status).toUpperCase();
  if (!['VERIFIED', 'FAILED'].includes(nextStatus)) {
    throw httpError(400, 'Status must be VERIFIED or FAILED.');
  }
  const res = await query(
    `UPDATE backup_records
     SET status = $1, verified_at = NOW(), notes = COALESCE($2, notes)
     WHERE id = $3 RETURNING *`,
    [nextStatus, notes?.trim() || null, id]
  );
  if (!res.rowCount) throw httpError(404, 'Backup record not found.');

  await logAudit({
    userId: adminId,
    action: 'VERIFY_BACKUP_METADATA',
    entityType: 'BACKUP',
    entityId: id,
    newValues: { status: nextStatus },
    correlationId,
  });

  return res.rows[0];
}

module.exports = {
  listUsers,
  getUserDetail,
  updateUserAccountStatus,
  triggerUserPasswordReset,
  getRolesWithPermissions,
  getSystemSettings,
  updateSystemSettings,
  getSystemNotificationOverview,
  getSystemHealthOverview,
  listBackups,
  recordBackup,
  verifyBackup,
};
