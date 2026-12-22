const { pool, query } = require('../config/database');
const { hashPassToken, decryptPassToken } = require('../utils/passTokenUtils');
const { generateQrSvg } = require('../utils/qrCodeGenerator');
const { notifyUser, dispatchPostCommitNotification } = require('./notificationService');
const { httpError, formatDateOnly } = require('./transportCapacityHelper');

const PASS_SELECT = `
  SELECT
    tp.id,
    tp.pass_number,
    tp.passenger_allocation_id,
    tp.user_id,
    tp.verification_token_encrypted,
    tp.valid_from,
    tp.valid_until,
    tp.status AS stored_status,
    tp.status_reason,
    tp.issued_by,
    tp.issued_at,
    tp.suspended_at,
    tp.revoked_at,
    tp.created_at,
    tp.updated_at,
    pa.passenger_code,
    pa.applicant_type,
    pa.academic_period,
    pa.seat_number,
    pa.allocation_status,
    u.full_name AS holder_name,
    u.email AS holder_email,
    u.phone AS holder_phone,
    u.profile_image AS holder_photo,
    sp.student_registration_number,
    sp.department AS student_department,
    sp.academic_year AS student_academic_year,
    sp.semester AS student_semester,
    st.employee_id AS staff_employee_id,
    st.department AS staff_department,
    st.designation AS staff_designation,
    r.route_name,
    r.route_code,
    r.starting_point,
    r.destination,
    bs.stop_name AS boarding_stop_name,
    ds.stop_name AS dropoff_stop_name,
    s.schedule_name,
    s.schedule_code,
    s.departure_time,
    s.estimated_arrival_time,
    s.operating_days,
    v.registration_number AS vehicle_registration,
    v.vehicle_name,
    issuer.full_name AS issued_by_name
  FROM transport_passes tp
  JOIN passenger_allocations pa ON pa.id = tp.passenger_allocation_id
  JOIN users u ON u.id = tp.user_id
  LEFT JOIN student_profiles sp ON sp.user_id = u.id
  LEFT JOIN staff_profiles st ON st.user_id = u.id
  JOIN routes r ON r.id = pa.route_id
  JOIN stops bs ON bs.id = pa.boarding_stop_id
  LEFT JOIN stops ds ON ds.id = pa.dropoff_stop_id
  JOIN schedules s ON s.id = pa.schedule_id
  JOIN vehicles v ON v.id = s.vehicle_id
  LEFT JOIN users issuer ON issuer.id = tp.issued_by
`;

function computeEffectiveStatus(row) {
  const today = new Date().toISOString().slice(0, 10);
  const validUntil = formatDateOnly(row.valid_until);
  if (row.stored_status === 'ACTIVE' && validUntil && validUntil < today) {
    return 'EXPIRED';
  }
  return row.stored_status;
}

function formatPass(row, { includeQr = false, includeToken = false } = {}) {
  if (!row) return null;
  const isStudent = row.applicant_type === 'STUDENT';
  const effectiveStatus = computeEffectiveStatus(row);
  const rawToken = includeQr || includeToken ? decryptPassToken(row.verification_token_encrypted) : null;

  const formatted = {
    id: row.id,
    pass_number: row.pass_number,
    passenger_allocation_id: row.passenger_allocation_id,
    passenger_code: row.passenger_code,
    user_id: row.user_id,
    holder_name: row.holder_name,
    holder_photo: row.holder_photo,
    applicant_type: row.applicant_type,
    registration_or_employee_id: isStudent
      ? row.student_registration_number
      : row.staff_employee_id,
    department: isStudent ? row.student_department : row.staff_department,
    designation_or_year: isStudent
      ? row.student_academic_year
      : row.staff_designation,
    academic_period: row.academic_period,
    seat_number: row.seat_number,
    allocation_status: row.allocation_status,
    route_name: row.route_name,
    route_code: row.route_code,
    starting_point: row.starting_point,
    destination: row.destination,
    boarding_stop_name: row.boarding_stop_name,
    dropoff_stop_name: row.dropoff_stop_name,
    schedule_name: row.schedule_name,
    schedule_code: row.schedule_code,
    departure_time: row.departure_time,
    estimated_arrival_time: row.estimated_arrival_time,
    operating_days: row.operating_days,
    vehicle_registration: row.vehicle_registration,
    vehicle_name: row.vehicle_name,
    valid_from: formatDateOnly(row.valid_from),
    valid_until: formatDateOnly(row.valid_until),
    status: effectiveStatus,
    stored_status: row.stored_status,
    status_reason: row.status_reason,
    issued_by_name: row.issued_by_name,
    issued_at: row.issued_at,
    suspended_at: row.suspended_at,
    revoked_at: row.revoked_at,
  };

  if (includeToken && rawToken) {
    formatted.verification_token = rawToken;
  }
  if (includeQr && rawToken) {
    formatted.qr_svg = generateQrSvg(rawToken, { sizePx: 180 });
  }

  return formatted;
}

async function getMyPasses(userId) {
  const res = await query(
    `${PASS_SELECT}
     WHERE tp.user_id = $1
     ORDER BY CASE WHEN tp.status = 'ACTIVE' THEN 0 ELSE 1 END, tp.issued_at DESC`,
    [userId]
  );

  return res.rows.map((row) => formatPass(row, { includeQr: true, includeToken: true }));
}

async function getPassQrSvg(passId, actor) {
  const res = await query(`${PASS_SELECT} WHERE tp.id = $1 LIMIT 1`, [passId]);
  if (!res.rowCount) throw httpError(404, 'Transport pass not found.');
  const row = res.rows[0];
  if (actor.role !== 'ADMIN' && row.user_id !== actor.id) {
    throw httpError(403, 'You do not have permission to access this pass.');
  }
  const rawToken = decryptPassToken(row.verification_token_encrypted);
  if (!rawToken) throw httpError(500, 'Unable to render pass QR code.');
  return generateQrSvg(rawToken, { sizePx: 220 });
}

async function listAdminPasses({ search, status, applicantType, routeId, page = 1, limit = 15 } = {}) {
  const values = [];
  const where = [];

  if (applicantType) {
    values.push(String(applicantType).toUpperCase());
    where.push(`pa.applicant_type = $${values.length}`);
  }
  if (routeId) {
    values.push(routeId);
    where.push(`pa.route_id = $${values.length}`);
  }
  if (status) {
    const norm = String(status).toUpperCase();
    if (norm === 'EXPIRED') {
      where.push(`(tp.status = 'EXPIRED' OR (tp.status = 'ACTIVE' AND tp.valid_until < CURRENT_DATE))`);
    } else if (norm === 'ACTIVE') {
      where.push(`tp.status = 'ACTIVE' AND tp.valid_until >= CURRENT_DATE`);
    } else {
      values.push(norm);
      where.push(`tp.status = $${values.length}`);
    }
  }
  if (search) {
    values.push(`%${search.trim()}%`);
    where.push(`(
      tp.pass_number ILIKE $${values.length}
      OR pa.passenger_code ILIKE $${values.length}
      OR u.full_name ILIKE $${values.length}
      OR sp.student_registration_number ILIKE $${values.length}
      OR st.employee_id ILIKE $${values.length}
      OR r.route_code ILIKE $${values.length}
    )`);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRes = await query(
    `SELECT COUNT(*)::INTEGER AS total
     FROM transport_passes tp
     JOIN passenger_allocations pa ON pa.id = tp.passenger_allocation_id
     JOIN users u ON u.id = tp.user_id
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     LEFT JOIN staff_profiles st ON st.user_id = u.id
     JOIN routes r ON r.id = pa.route_id
     ${whereSql}`,
    values
  );

  values.push(limit);
  const limitIdx = values.length;
  values.push((page - 1) * limit);
  const offsetIdx = values.length;

  const listRes = await query(
    `${PASS_SELECT}
     ${whereSql}
     ORDER BY CASE WHEN tp.status = 'ACTIVE' THEN 0 ELSE 1 END, tp.issued_at DESC
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    values
  );

  return {
    items: listRes.rows.map((row) => formatPass(row, { includeQr: false, includeToken: false })),
    pagination: {
      page,
      limit,
      total: countRes.rows[0].total,
      total_pages: Math.ceil(countRes.rows[0].total / limit),
    },
  };
}

async function getAdminPassById(id) {
  const res = await query(`${PASS_SELECT} WHERE tp.id = $1 LIMIT 1`, [id]);
  if (!res.rowCount) throw httpError(404, 'Transport pass not found.');
  return formatPass(res.rows[0], { includeQr: true, includeToken: true });
}

async function suspendPass(id, adminId, reason = null) {
  const client = await pool.connect();
  let postCommitNotif = null;
  try {
    await client.query('BEGIN');
    const res = await client.query(`SELECT * FROM transport_passes WHERE id = $1 FOR UPDATE`, [id]);
    if (!res.rowCount) throw httpError(404, 'Transport pass not found.');
    const pass = res.rows[0];
    if (pass.status === 'REVOKED') {
      throw httpError(409, 'A revoked pass cannot be suspended.');
    }
    if (pass.status === 'SUSPENDED') {
      throw httpError(409, 'This pass is already suspended.');
    }

    await client.query(
      `UPDATE transport_passes
       SET status = 'SUSPENDED', suspended_at = NOW(), status_reason = $1, updated_at = NOW()
       WHERE id = $2`,
      [reason?.trim() || 'Pass suspended by administrator.', id]
    );

    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_values, new_values)
       VALUES ($1, 'SUSPEND_PASS', 'TRANSPORT_PASS', $2, $3::jsonb, $4::jsonb)`,
      [adminId, id, JSON.stringify({ status: pass.status }), JSON.stringify({ status: 'SUSPENDED', reason })]
    );

    const notifRes = await notifyUser(
      {
        userId: pass.user_id,
        title: `Transport Pass ${pass.pass_number} Suspended`,
        message: `Your transport pass (${pass.pass_number}) has been suspended.${reason ? ` Reason: ${reason.trim()}` : ''}`,
        notificationType: 'PASS_UPDATE',
        referenceType: 'TRANSPORT_PASS',
        referenceId: id,
      },
      client
    );
    postCommitNotif = notifRes.notification;

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  dispatchPostCommitNotification(postCommitNotif);
  return getAdminPassById(id);
}

async function revokePass(id, adminId, reason = null) {
  const client = await pool.connect();
  let postCommitNotif = null;
  try {
    await client.query('BEGIN');
    const res = await client.query(`SELECT * FROM transport_passes WHERE id = $1 FOR UPDATE`, [id]);
    if (!res.rowCount) throw httpError(404, 'Transport pass not found.');
    const pass = res.rows[0];
    if (pass.status === 'REVOKED') {
      throw httpError(409, 'This pass is already revoked.');
    }

    await client.query(
      `UPDATE transport_passes
       SET status = 'REVOKED', revoked_at = NOW(), status_reason = $1, updated_at = NOW()
       WHERE id = $2`,
      [reason?.trim() || 'Pass revoked by administrator.', id]
    );

    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_values, new_values)
       VALUES ($1, 'REVOKE_PASS', 'TRANSPORT_PASS', $2, $3::jsonb, $4::jsonb)`,
      [adminId, id, JSON.stringify({ status: pass.status }), JSON.stringify({ status: 'REVOKED', reason })]
    );

    const notifRes = await notifyUser(
      {
        userId: pass.user_id,
        title: `Transport Pass ${pass.pass_number} Revoked`,
        message: `Your transport pass (${pass.pass_number}) has been revoked.${reason ? ` Reason: ${reason.trim()}` : ''}`,
        notificationType: 'PASS_UPDATE',
        referenceType: 'TRANSPORT_PASS',
        referenceId: id,
      },
      client
    );
    postCommitNotif = notifRes.notification;

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  dispatchPostCommitNotification(postCommitNotif);
  return getAdminPassById(id);
}

/**
 * Verifies a pass using its hashed verification token.
 * Returns clear, structured verification results without leaking private user fields.
 */
async function verifyPassToken(rawToken, adminId) {
  const token = String(rawToken || '').trim();
  if (!token) {
    throw httpError(400, 'Please scan or enter a pass verification token.');
  }

  const tokenHash = hashPassToken(token);
  const res = await query(`${PASS_SELECT} WHERE tp.verification_token_hash = $1 LIMIT 1`, [tokenHash]);

  if (!res.rowCount) {
    await query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_values)
       VALUES ($1, 'VERIFY_PASS_INVALID', 'TRANSPORT_PASS', 'UNKNOWN', $2::jsonb)`,
      [adminId, JSON.stringify({ valid: false, status: 'INVALID' })]
    );
    return {
      valid: false,
      status: 'INVALID',
      message: 'Unknown or invalid transport pass verification token.',
      pass: null,
    };
  }

  const row = res.rows[0];
  const today = new Date().toISOString().slice(0, 10);
  const validFrom = formatDateOnly(row.valid_from);
  const validUntil = formatDateOnly(row.valid_until);
  const effectiveStatus = computeEffectiveStatus(row);

  let valid = false;
  let resultStatus = effectiveStatus;
  let message = '';

  if (effectiveStatus === 'REVOKED') {
    message = `Transport pass ${row.pass_number} has been REVOKED.${row.status_reason ? ` (${row.status_reason})` : ''}`;
  } else if (effectiveStatus === 'SUSPENDED') {
    message = `Transport pass ${row.pass_number} is currently SUSPENDED.${row.status_reason ? ` (${row.status_reason})` : ''}`;
  } else if (effectiveStatus === 'PENDING') {
    message = `Transport pass ${row.pass_number} is PENDING activation.`;
  } else if (effectiveStatus === 'EXPIRED') {
    message = `Transport pass ${row.pass_number} EXPIRED on ${validUntil}.`;
  } else if (row.allocation_status !== 'ACTIVE') {
    resultStatus = row.allocation_status;
    message = `Associated passenger allocation is ${row.allocation_status}.`;
  } else if (validFrom && validFrom > today) {
    resultStatus = 'NOT_YET_VALID';
    message = `Transport pass ${row.pass_number} is not valid until ${validFrom}.`;
  } else {
    valid = true;
    resultStatus = 'ACTIVE';
    message = `Valid active transport pass (${row.pass_number}).`;
  }

  const safeSummary = {
    id: row.id,
    pass_number: row.pass_number,
    holder_name: row.holder_name,
    applicant_type: row.applicant_type,
    registration_or_employee_id:
      row.applicant_type === 'STUDENT' ? row.student_registration_number : row.staff_employee_id,
    department:
      row.applicant_type === 'STUDENT' ? row.student_department : row.staff_department,
    route_name: row.route_name,
    route_code: row.route_code,
    boarding_stop_name: row.boarding_stop_name,
    dropoff_stop_name: row.dropoff_stop_name,
    schedule_name: row.schedule_name,
    schedule_code: row.schedule_code,
    seat_number: row.seat_number,
    valid_from: validFrom,
    valid_until: validUntil,
    status: effectiveStatus,
  };

  await query(
    `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_values)
     VALUES ($1, 'VERIFY_PASS', 'TRANSPORT_PASS', $2, $3::jsonb)`,
    [adminId, row.id, JSON.stringify({ valid, status: resultStatus, pass_number: row.pass_number })]
  );

  return {
    valid,
    status: resultStatus,
    message,
    pass: safeSummary,
  };
}

module.exports = {
  getMyPasses,
  getPassQrSvg,
  listAdminPasses,
  getAdminPassById,
  suspendPass,
  revokePass,
  verifyPassToken,
};
