const crypto = require('crypto');
const { pool, query } = require('../config/database');
const { hashPassword } = require('../utils/passwordUtils');
const { generateOpaqueToken, hashToken } = require('../utils/tokenUtils');
const env = require('../config/env');
const { sendVerificationEmail } = require('./emailService');

function httpError(statusCode, message, errors = []) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.errors = errors;
  return error;
}

const DRIVER_SELECT = `
  u.id AS user_id, u.full_name, u.email, u.phone, u.profile_image,
  u.is_active AS account_active, u.is_verified,
  dp.id, dp.employee_id, dp.department, dp.joining_date,
  dp.license_number, dp.license_expiry_date, dp.experience_years,
  dp.employment_status, dp.license_verification_status,
  dp.address, dp.emergency_contact_name, dp.emergency_contact_phone, dp.remarks,
  dp.created_at, dp.updated_at
`;

function notFound(message = 'Driver not found.') {
  return httpError(404, message);
}

function conflict(message) {
  return httpError(409, message);
}

async function findDriverProfile(id) {
  const result = await query(
    `SELECT ${DRIVER_SELECT} FROM driver_profiles dp
     JOIN users u ON u.id = dp.user_id
     WHERE dp.id = $1 LIMIT 1`,
    [id]
  );
  if (!result.rows[0]) throw notFound();
  return result.rows[0];
}

async function findProfileByUserId(userId) {
  const result = await query(
    `SELECT ${DRIVER_SELECT} FROM driver_profiles dp
     JOIN users u ON u.id = dp.user_id
     WHERE dp.user_id = $1 LIMIT 1`,
    [userId]
  );
  if (!result.rows[0]) throw notFound('Driver profile not found.');
  return result.rows[0];
}

async function createDriver(body) {
  const email = String(body.email || '').trim().toLowerCase();
  const duplicateUser = await query(
    'SELECT id FROM users WHERE LOWER(email)=LOWER($1) LIMIT 1',
    [email]
  );
  if (duplicateUser.rowCount) throw conflict('A user account already exists with this email.');

  const duplicateProfile = await query(
    `SELECT id FROM driver_profiles
     WHERE LOWER(employee_id)=LOWER($1) OR LOWER(license_number)=LOWER($2)
     LIMIT 1`,
    [body.employee_id.trim(), body.license_number.trim()]
  );
  if (duplicateProfile.rowCount) throw conflict('Employee ID or license number already exists.');

  const randomPassword = crypto.randomBytes(24).toString('base64url');
  const passwordHash = await hashPassword(randomPassword);
  const client = await pool.connect();
  let createdUserId;
  let rawVerificationToken = null;

  try {
    await client.query('BEGIN');
    const role = await client.query("SELECT id FROM roles WHERE role_name='DRIVER' LIMIT 1");
    if (!role.rowCount) throw httpError(500, 'Driver role is not configured.');

    const userResult = await client.query(
      `INSERT INTO users (
        role_id, full_name, email, phone, password_hash, profile_image,
        is_active, is_verified
      ) VALUES ($1,$2,$3,$4,$5,$6,TRUE,FALSE)
      RETURNING id`,
      [
        role.rows[0].id,
        body.full_name.trim(),
        email,
        body.phone?.trim() || null,
        passwordHash,
        body.profile_image_url?.trim() || null,
      ]
    );
    createdUserId = userResult.rows[0].id;

    const profileResult = await client.query(
      `INSERT INTO driver_profiles (
        user_id, employee_id, department, joining_date, license_number,
        license_expiry_date, experience_years, employment_status,
        license_verification_status, address, emergency_contact_name,
        emergency_contact_phone, remarks
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      RETURNING id`,
      [
        createdUserId,
        body.employee_id.trim(),
        body.department?.trim() || null,
        body.joining_date || null,
        body.license_number.trim(),
        body.license_expiry_date,
        Number(body.experience_years || 0),
        body.employment_status || 'ACTIVE',
        body.license_verification_status || 'PENDING_VERIFICATION',
        body.address?.trim() || null,
        body.emergency_contact_name?.trim() || null,
        body.emergency_contact_phone?.trim() || null,
        body.remarks?.trim() || null,
      ]
    );

    rawVerificationToken = generateOpaqueToken();
    await client.query(
      `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at)
       VALUES ($1,$2,NOW() + INTERVAL '24 hours')`,
      [createdUserId, hashToken(rawVerificationToken)]
    );
    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_values)
       VALUES ($1,'CREATE','DRIVER',$2,$3::jsonb)`,
      [body.actor_id, profileResult.rows[0].id, JSON.stringify({
        employee_id: body.employee_id,
        email,
        employment_status: body.employment_status || 'ACTIVE',
      })]
    );
    await client.query('COMMIT');

    await sendVerificationEmail({
      to: email,
      fullName: body.full_name.trim(),
      rawToken: rawVerificationToken,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23505') throw conflict('Employee ID, license number, or email already exists.');
    throw error;
  } finally {
    client.release();
  }

  return findProfileByUserId(createdUserId);
}

async function listDrivers({ search, employmentStatus, availability, licenseStatus, page = 1, limit = 10, warningDays = 30 }) {
  const values = [];
  const where = [];

  if (search) {
    values.push(`%${search.trim()}%`);
    where.push(`(u.full_name ILIKE $${values.length} OR u.email ILIKE $${values.length} OR dp.employee_id ILIKE $${values.length} OR dp.license_number ILIKE $${values.length})`);
  }
  if (employmentStatus) {
    values.push(employmentStatus);
    where.push(`dp.employment_status=$${values.length}`);
  }
  if (licenseStatus) {
    if (licenseStatus === 'EXPIRED') {
      where.push('dp.license_expiry_date < CURRENT_DATE');
    } else if (licenseStatus === 'EXPIRING_SOON') {
      values.push(warningDays);
      where.push(`dp.license_expiry_date >= CURRENT_DATE AND dp.license_expiry_date <= CURRENT_DATE + ($${values.length} || ' days')::INTERVAL`);
    } else if (licenseStatus === 'PENDING_VERIFICATION') {
      where.push("dp.license_verification_status='PENDING_VERIFICATION'");
    } else if (licenseStatus === 'VALID') {
      where.push("dp.license_expiry_date >= CURRENT_DATE AND dp.license_verification_status='VERIFIED'");
    }
  }

  const baseWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const count = await query(
    `SELECT COUNT(*)::INTEGER AS total
     FROM driver_profiles dp JOIN users u ON u.id=dp.user_id ${baseWhere}`,
    values
  );

  values.push(warningDays);
  const warningIndex = values.length;
  values.push(limit);
  const limitIndex = values.length;
  values.push((page - 1) * limit);
  const offsetIndex = values.length;

  const result = await query(
    `SELECT ${DRIVER_SELECT},
      CASE
        WHEN EXISTS (
          SELECT 1 FROM trips t
          WHERE t.driver_id=dp.id AND t.trip_status='IN_PROGRESS'
        ) THEN 'ON_TRIP'
        WHEN EXISTS (
          SELECT 1 FROM driver_availability da
          WHERE da.driver_id=dp.id AND da.availability_status='UNAVAILABLE'
            AND da.available_from <= NOW() AND da.available_until >= NOW()
        ) THEN 'UNAVAILABLE'
        WHEN dp.employment_status='ACTIVE' AND u.is_active=TRUE THEN 'AVAILABLE'
        ELSE 'UNAVAILABLE'
      END AS availability,
      CASE
        WHEN dp.license_expiry_date < CURRENT_DATE THEN 'EXPIRED'
        WHEN dp.license_expiry_date <= CURRENT_DATE + ($${warningIndex} || ' days')::INTERVAL THEN 'EXPIRING_SOON'
        WHEN dp.license_verification_status='PENDING_VERIFICATION' THEN 'PENDING_VERIFICATION'
        ELSE 'VALID'
      END AS license_status
     FROM driver_profiles dp JOIN users u ON u.id=dp.user_id
     ${baseWhere}
     ORDER BY dp.created_at DESC
     LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
    values
  );

  let items = result.rows;
  if (availability) items = items.filter((row) => row.availability === availability);
  return {
    items,
    pagination: {
      page,
      limit,
      total: count.rows[0].total,
      total_pages: Math.ceil(count.rows[0].total / limit),
    },
  };
}

async function getDriver(id) {
  const driver = await findDriverProfile(id);
  const trips = await query(
    `SELECT t.*, v.registration_number, v.vehicle_name, r.route_name
     FROM trips t
     JOIN vehicles v ON v.id=t.vehicle_id
     JOIN routes r ON r.id=t.route_id
     WHERE t.driver_id=$1
     ORDER BY t.trip_date DESC,
       COALESCE(t.scheduled_start_time, '00:00:00'::time) DESC`,
    [id]
  );
  const upcoming = trips.rows.filter((row) => ['SCHEDULED', 'DELAYED', 'IN_PROGRESS'].includes(row.trip_status));
  const history = trips.rows.filter((row) => ['COMPLETED', 'CANCELLED'].includes(row.trip_status));
  return { ...driver, upcoming_trips: upcoming, trip_history: history };
}

async function getDriverTrips(id) {
  await findDriverProfile(id);
  const result = await query(
    `SELECT t.*, v.registration_number, v.vehicle_name, r.route_name
     FROM trips t JOIN vehicles v ON v.id=t.vehicle_id JOIN routes r ON r.id=t.route_id
     WHERE t.driver_id=$1
     ORDER BY t.trip_date DESC, t.scheduled_start_time DESC`,
    [id]
  );
  return result.rows;
}

async function updateDriver(id, body, actorId) {
  const existing = await findDriverProfile(id);
  if (body.email) {
    const emailResult = await query(
      'SELECT id FROM users WHERE LOWER(email)=LOWER($1) AND id<>$2 LIMIT 1',
      [body.email.trim().toLowerCase(), existing.user_id]
    );
    if (emailResult.rowCount) throw conflict('Email address already exists.');
  }
  if (body.employee_id) {
    const result = await query(
      'SELECT id FROM driver_profiles WHERE LOWER(employee_id)=LOWER($1) AND id<>$2 LIMIT 1',
      [body.employee_id.trim(), id]
    );
    if (result.rowCount) throw conflict('Employee ID already exists.');
  }
  if (body.license_number) {
    const result = await query(
      'SELECT id FROM driver_profiles WHERE LOWER(license_number)=LOWER($1) AND id<>$2 LIMIT 1',
      [body.license_number.trim(), id]
    );
    if (result.rowCount) throw conflict('License number already exists.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE users SET full_name=COALESCE($1,full_name),
        email=COALESCE($2,email), phone=COALESCE($3,phone),
        profile_image=COALESCE($4,profile_image), updated_at=NOW()
       WHERE id=$5`,
      [
        body.full_name?.trim(),
        body.email?.trim().toLowerCase(),
        body.phone?.trim() || null,
        body.profile_image_url?.trim() || null,
        existing.user_id,
      ]
    );
    await client.query(
      `UPDATE driver_profiles SET
        employee_id=COALESCE($1,employee_id),
        department=COALESCE($2,department),
        joining_date=COALESCE($3,joining_date),
        license_number=COALESCE($4,license_number),
        license_expiry_date=COALESCE($5,license_expiry_date),
        experience_years=COALESCE($6,experience_years),
        employment_status=COALESCE($7,employment_status),
        license_verification_status=COALESCE($8,license_verification_status),
        address=COALESCE($9,address),
        emergency_contact_name=COALESCE($10,emergency_contact_name),
        emergency_contact_phone=COALESCE($11,emergency_contact_phone),
        remarks=COALESCE($12,remarks),
        updated_at=NOW()
       WHERE id=$13`,
      [
        body.employee_id?.trim(),
        body.department?.trim(),
        body.joining_date || null,
        body.license_number?.trim(),
        body.license_expiry_date || null,
        body.experience_years !== undefined ? Number(body.experience_years) : null,
        body.employment_status,
        body.license_verification_status,
        body.address?.trim(),
        body.emergency_contact_name?.trim(),
        body.emergency_contact_phone?.trim(),
        body.remarks?.trim(),
        id,
      ]
    );
    await client.query(
      `INSERT INTO audit_logs (user_id,action,entity_type,entity_id,old_values,new_values)
       VALUES ($1,'UPDATE','DRIVER',$2,$3::jsonb,$4::jsonb)`,
      [actorId, id, JSON.stringify(existing), JSON.stringify(body)]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23505') throw conflict('Duplicate employee ID, license number, or email.');
    throw error;
  } finally {
    client.release();
  }
  return findDriverProfile(id);
}

async function changeEmploymentStatus(id, status, actorId) {
  const existing = await findDriverProfile(id);
  if (!['ACTIVE', 'INACTIVE', 'SUSPENDED', 'ON_LEAVE'].includes(status)) throw httpError(400, 'Invalid employment status.');
  if (status === 'INACTIVE' || status === 'SUSPENDED') {
    const activeTrip = await query(
      `SELECT id FROM trips WHERE driver_id=$1
       AND trip_status='IN_PROGRESS' AND trip_date=CURRENT_DATE LIMIT 1`,
      [id]
    );
    if (activeTrip.rowCount) throw conflict('This driver cannot be deactivated while an active trip is running.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'UPDATE driver_profiles SET employment_status=$1, updated_at=NOW() WHERE id=$2',
      [status, id]
    );
    await client.query(
      'UPDATE users SET is_active=$1, updated_at=NOW() WHERE id=$2',
      [status === 'ACTIVE' || status === 'ON_LEAVE', existing.user_id]
    );
    await client.query(
      `INSERT INTO audit_logs (user_id,action,entity_type,entity_id,old_values,new_values)
       VALUES ($1,'CHANGE_STATUS','DRIVER',$2,$3::jsonb,$4::jsonb)`,
      [actorId, id, JSON.stringify({ employment_status: existing.employment_status }), JSON.stringify({ employment_status: status })]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return findDriverProfile(id);
}

async function deactivateDriver(id, actorId) {
  return changeEmploymentStatus(id, 'INACTIVE', actorId);
}

async function getStats(warningDays = 30) {
  const result = await query(
    `SELECT
      COUNT(*)::INTEGER AS total,
      COUNT(*) FILTER (WHERE dp.employment_status='ACTIVE' AND u.is_active=TRUE)::INTEGER AS active,
      COUNT(*) FILTER (WHERE dp.employment_status='INACTIVE')::INTEGER AS inactive,
      COUNT(*) FILTER (
        WHERE dp.employment_status='ACTIVE' AND u.is_active=TRUE
          AND dp.license_expiry_date >= CURRENT_DATE
          AND dp.license_verification_status='VERIFIED'
          AND NOT EXISTS (
            SELECT 1 FROM trips t WHERE t.driver_id=dp.id
              AND t.trip_status='IN_PROGRESS'
          )
          AND NOT EXISTS (
            SELECT 1 FROM driver_availability da
            WHERE da.driver_id=dp.id AND da.availability_status='UNAVAILABLE'
              AND da.available_from<=NOW() AND da.available_until>=NOW()
          )
      )::INTEGER AS available,
      COUNT(*) FILTER (
        WHERE EXISTS (
          SELECT 1 FROM trips t WHERE t.driver_id=dp.id
            AND t.trip_status='IN_PROGRESS'
        )
      )::INTEGER AS on_trip,
      COUNT(*) FILTER (WHERE dp.license_expiry_date<CURRENT_DATE)::INTEGER AS expired_licenses,
      COUNT(*) FILTER (
        WHERE dp.license_expiry_date>=CURRENT_DATE
          AND dp.license_expiry_date<=CURRENT_DATE+($1 || ' days')::INTERVAL
      )::INTEGER AS expiring_licenses
     FROM driver_profiles dp JOIN users u ON u.id=dp.user_id`,
    [String(warningDays)]
  );
  return result.rows[0];
}

async function getAlerts(warningDays = 30) {
  const result = await query(
    `SELECT
      COALESCE(jsonb_agg(jsonb_build_object(
        'id',dp.id,'employee_id',dp.employee_id,'full_name',u.full_name,
        'alert','LICENSE_EXPIRED','expiry_date',dp.license_expiry_date
      )) FILTER (WHERE dp.license_expiry_date<CURRENT_DATE),'[]') AS expired,
      COALESCE(jsonb_agg(jsonb_build_object(
        'id',dp.id,'employee_id',dp.employee_id,'full_name',u.full_name,
        'alert','LICENSE_EXPIRING_SOON','expiry_date',dp.license_expiry_date
      )) FILTER (
        WHERE dp.license_expiry_date>=CURRENT_DATE
          AND dp.license_expiry_date<=CURRENT_DATE+($1 || ' days')::INTERVAL
      ),'[]') AS expiring_soon,
      COALESCE(jsonb_agg(jsonb_build_object(
        'id',dp.id,'employee_id',dp.employee_id,'full_name',u.full_name,
        'alert','LICENSE_PENDING_VERIFICATION'
      )) FILTER (
        WHERE dp.license_verification_status='PENDING_VERIFICATION'
      ),'[]') AS pending_verification
     FROM driver_profiles dp JOIN users u ON u.id=dp.user_id`,
    [String(warningDays)]
  );
  return result.rows[0];
}

async function getAvailability(id) {
  await findDriverProfile(id);
  const result = await query(
    `SELECT da.*, u.full_name AS created_by_name
     FROM driver_availability da LEFT JOIN users u ON u.id=da.created_by
     WHERE da.driver_id=$1
     ORDER BY da.available_from DESC`,
    [id]
  );
  const upcomingTrips = await query(
    `SELECT t.*, v.registration_number, r.route_name
     FROM trips t JOIN vehicles v ON v.id=t.vehicle_id JOIN routes r ON r.id=t.route_id
     WHERE t.driver_id=$1 AND t.trip_status IN ('SCHEDULED','DELAYED','IN_PROGRESS')
     ORDER BY t.trip_date ASC, t.scheduled_start_time ASC`,
    [id]
  );
  return { records: result.rows, upcoming_assignments: upcomingTrips.rows };
}

async function createAvailability(id, body, actorId) {
  await findDriverProfile(id);
  const conflictTrip = await query(
    `SELECT t.id FROM trips t
     WHERE t.driver_id=$1
       AND t.trip_status IN ('SCHEDULED','IN_PROGRESS','DELAYED')
       AND (
         CASE WHEN t.scheduled_start_time IS NULL THEN t.trip_date::timestamp
         ELSE (t.trip_date::text || ' ' || t.scheduled_start_time::text)::timestamp END
       ) < $3
       AND (
         CASE WHEN t.scheduled_end_time IS NULL
           THEN (t.trip_date::text || ' ' || COALESCE(t.scheduled_start_time::text,'23:59:00'))::timestamp + INTERVAL '1 hour'
         ELSE (t.trip_date::text || ' ' || t.scheduled_end_time::text)::timestamp END
       ) > $2
     LIMIT 1`,
    [id, body.available_from, body.available_until]
  );
  if (conflictTrip.rowCount) throw conflict('This unavailable period overlaps an assigned trip.');

  const result = await query(
    `INSERT INTO driver_availability (
      driver_id, available_from, available_until, availability_status, reason, created_by
    ) VALUES ($1,$2,$3,$4,$5,$6)
    RETURNING *`,
    [id, body.available_from, body.available_until, body.availability_status || 'UNAVAILABLE', body.reason?.trim() || null, actorId]
  );
  return result.rows[0];
}

async function updateAvailability(id, recordId, body) {
  const fields = [
    ['available_from', body.available_from],
    ['available_until', body.available_until],
    ['availability_status', body.availability_status],
    ['reason', body.reason?.trim()],
  ];
  const present = fields.filter(([, value]) => value !== undefined);
  if (!present.length) throw httpError(400, 'No availability changes supplied.');
  const setSql = present.map(([,], i) => `${present[i][0]}=$${i + 1}`).join(', ');
  const values = present.map(([, value]) => value);
  values.push(id, recordId);
  const result = await query(
    `UPDATE driver_availability SET ${setSql}, updated_at=NOW()
     WHERE driver_id=$${values.length - 1} AND id=$${values.length}
     RETURNING *`,
    values
  );
  if (!result.rowCount) throw notFound('Availability record not found.');
  return result.rows[0];
}

async function cancelAvailability(id, recordId) {
  const result = await query(
    `DELETE FROM driver_availability
     WHERE id=$1 AND driver_id=$2
       AND available_from>NOW()
     RETURNING id`,
    [recordId, id]
  );
  if (!result.rowCount) throw httpError(409, 'Only future availability records can be cancelled.');
  return true;
}

async function validateDriverAssignment(driverId) {
  const driver = await findDriverProfile(driverId);
  if (!driver.account_active || driver.employment_status !== 'ACTIVE') throw conflict('Driver is not active.');
  if (driver.license_expiry_date < new Date().toISOString().slice(0, 10)) throw conflict('Driver license is expired.');
  if (driver.license_verification_status !== 'VERIFIED') throw conflict('Driver license is not verified.');
  const trip = await query(
    `SELECT id FROM trips WHERE driver_id=$1
     AND trip_status IN ('IN_PROGRESS','DELAYED','SCHEDULED')
     LIMIT 1`,
    [driverId]
  );
  if (trip.rowCount) throw conflict('Driver has an overlapping or active trip.');
  const unavailable = await query(
    `SELECT id FROM driver_availability
     WHERE driver_id=$1 AND availability_status='UNAVAILABLE'
       AND available_from<=NOW() AND available_until>=NOW()
     LIMIT 1`,
    [driverId]
  );
  if (unavailable.rowCount) throw conflict('Driver is currently unavailable.');
  return driver;
}

module.exports = {
  createDriver,
  listDrivers,
  getDriver,
  getDriverTrips,
  updateDriver,
  changeEmploymentStatus,
  deactivateDriver,
  getStats,
  getAlerts,
  getAvailability,
  createAvailability,
  updateAvailability,
  cancelAvailability,
  validateDriverAssignment,
  findProfileByUserId,
};
