const { pool, query } = require('../config/database');
const { hashPassToken } = require('../utils/passTokenUtils');
const { haversineKm } = require('./etaService');
const { notifyUser, dispatchPostCommitNotification } = require('./notificationService');

let attendanceBroadcaster = null;

function registerAttendanceBroadcaster(fn) {
  attendanceBroadcaster = typeof fn === 'function' ? fn : null;
}

function emitAttendanceEvent(tripId, passengerUserId, eventName, payload) {
  if (!attendanceBroadcaster) return;
  try {
    attendanceBroadcaster(tripId, passengerUserId, eventName, payload);
  } catch {
    // non-fatal
  }
}

function httpError(statusCode, message, errors = []) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.errors = errors;
  return err;
}

function formatDateOnly(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

async function authorizeTripActor(tripId, actor, client = pool) {
  const tripRes = await client.query(
    `SELECT t.*, r.route_name, r.route_code, v.registration_number, v.vehicle_name,
            s.schedule_name, s.schedule_code, s.departure_time,
            dp.user_id AS driver_user_id, u.full_name AS driver_name
     FROM trips t
     JOIN routes r ON r.id = t.route_id
     JOIN vehicles v ON v.id = t.vehicle_id
     LEFT JOIN schedules s ON s.id = t.schedule_id
     JOIN driver_profiles dp ON dp.id = t.driver_id
     JOIN users u ON u.id = dp.user_id
     WHERE t.id = $1 LIMIT 1`,
    [tripId]
  );
  if (!tripRes.rowCount) throw httpError(404, 'Trip not found.');
  const trip = tripRes.rows[0];
  trip.trip_date = formatDateOnly(trip.trip_date);

  if (actor.role === 'DRIVER' && trip.driver_user_id !== actor.id) {
    throw httpError(403, 'You can only manage attendance for trips assigned to you.');
  }
  if (!['ADMIN', 'DRIVER'].includes(actor.role)) {
    throw httpError(403, 'Unauthorized to manage trip attendance.');
  }
  return trip;
}

async function getTripAttendanceRoster(tripId, actor, { stopId } = {}) {
  const trip = await authorizeTripActor(tripId, actor);

  const [stopsRes, rosterRes, auditRes] = await Promise.all([
    query(
      `SELECT rs.stop_id, rs.stop_sequence, st.stop_name, st.latitude, st.longitude
       FROM route_stops rs JOIN stops st ON st.id = rs.stop_id
       WHERE rs.route_id = $1 AND rs.is_active = TRUE
       ORDER BY rs.stop_sequence ASC`,
      [trip.route_id]
    ),
    query(
      `SELECT pa.id AS passenger_allocation_id, pa.passenger_code, pa.user_id AS passenger_user_id,
              pa.applicant_type, pa.boarding_stop_id AS allocated_boarding_stop_id,
              pa.dropoff_stop_id AS allocated_dropoff_stop_id, pa.seat_number,
              u.full_name AS passenger_name,
              sp.student_registration_number, stp.employee_id AS staff_employee_id,
              COALESCE(sp.department, stp.department) AS department,
              bs.stop_name AS boarding_stop_name, rs_b.stop_sequence AS boarding_stop_sequence,
              ds.stop_name AS dropoff_stop_name,
              tp.pass_number,
              CASE WHEN tp.status = 'ACTIVE' AND tp.valid_until < CURRENT_DATE THEN 'EXPIRED' ELSE tp.status END AS pass_status,
              ta.id AS attendance_id,
              COALESCE(ta.attendance_status, 'EXPECTED') AS attendance_status,
              ta.boarded_at, ta.dropped_off_at, ta.verification_method, ta.remarks,
              ta.boarding_stop_id AS recorded_boarding_stop_id,
              ta.dropoff_stop_id AS recorded_dropoff_stop_id
       FROM passenger_allocations pa
       JOIN users u ON u.id = pa.user_id
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN staff_profiles stp ON stp.user_id = u.id
       JOIN stops bs ON bs.id = pa.boarding_stop_id
       LEFT JOIN route_stops rs_b ON rs_b.route_id = $2 AND rs_b.stop_id = pa.boarding_stop_id
       LEFT JOIN stops ds ON ds.id = pa.dropoff_stop_id
       LEFT JOIN LATERAL (
         SELECT pass_number, status, valid_until
         FROM transport_passes tp2
         WHERE tp2.passenger_allocation_id = pa.id
         ORDER BY tp2.issued_at DESC LIMIT 1
       ) tp ON TRUE
       LEFT JOIN trip_attendance ta ON ta.trip_id = $1 AND ta.passenger_allocation_id = pa.id
       WHERE pa.allocation_status = 'ACTIVE'
         AND $3::date BETWEEN pa.transport_start_date AND pa.transport_end_date
         AND (pa.schedule_id = $4 OR ($4 IS NULL AND pa.route_id = $2))
       ORDER BY COALESCE(rs_b.stop_sequence, 999) ASC, u.full_name ASC`,
      [tripId, trip.route_id, trip.trip_date, trip.schedule_id]
    ),
    query(
      `SELECT al.*, u.full_name AS changed_by_name, ta.passenger_user_id
       FROM attendance_audit_logs al
       JOIN trip_attendance ta ON ta.id = al.attendance_id
       JOIN users u ON u.id = al.changed_by
       WHERE ta.trip_id = $1
       ORDER BY al.created_at DESC
       LIMIT 100`,
      [tripId]
    ),
  ]);

  let passengers = rosterRes.rows.map((r) => ({
    ...r,
    registration_or_employee_id:
      r.applicant_type === 'STUDENT' ? r.student_registration_number : r.staff_employee_id,
  }));

  if (stopId) {
    passengers = passengers.filter(
      (p) => p.allocated_boarding_stop_id === stopId || p.allocated_dropoff_stop_id === stopId
    );
  }

  const summary = {
    total_expected: passengers.length,
    expected: passengers.filter((p) => p.attendance_status === 'EXPECTED').length,
    boarded: passengers.filter((p) => ['BOARDED', 'DROPPED_OFF'].includes(p.attendance_status)).length,
    currently_onboard: passengers.filter((p) => p.attendance_status === 'BOARDED').length,
    dropped_off: passengers.filter((p) => p.attendance_status === 'DROPPED_OFF').length,
    absent: passengers.filter((p) => p.attendance_status === 'ABSENT').length,
    missed_pickup: passengers.filter((p) => p.attendance_status === 'MISSED_PICKUP').length,
  };

  return {
    trip,
    stops: stopsRes.rows,
    summary,
    passengers,
    audit_logs: auditRes.rows,
  };
}

async function recordAttendance(tripId, actor, payload) {
  const targetStatus = String(payload.attendance_status || '').toUpperCase();
  if (!['BOARDED', 'DROPPED_OFF', 'ABSENT', 'MISSED_PICKUP', 'CANCELLED'].includes(targetStatus)) {
    throw httpError(400, 'Invalid attendance status.');
  }
  if (!payload.passenger_allocation_id) {
    throw httpError(400, 'passenger_allocation_id is required.');
  }

  const client = await pool.connect();
  let attendanceRow;
  let postCommit = null;

  try {
    await client.query('BEGIN');
    const trip = await authorizeTripActor(tripId, actor, client);
    if (trip.trip_status === 'CANCELLED') {
      throw httpError(409, 'Cannot record attendance for a cancelled trip.');
    }

    const allocRes = await client.query(
      `SELECT * FROM passenger_allocations
       WHERE id = $1 AND allocation_status = 'ACTIVE'
         AND $2::date BETWEEN transport_start_date AND transport_end_date
         AND (schedule_id = $3 OR ($3 IS NULL AND route_id = $4))
       LIMIT 1`,
      [payload.passenger_allocation_id, trip.trip_date, trip.schedule_id, trip.route_id]
    );
    if (!allocRes.rowCount) {
      throw httpError(400, 'Passenger is not actively allocated to this trip.');
    }
    const alloc = allocRes.rows[0];

    const boardingStopId = payload.boarding_stop_id || alloc.boarding_stop_id;
    const dropoffStopId = payload.dropoff_stop_id || alloc.dropoff_stop_id || null;

    // Validate stops belong to the trip's route
    const stopCheck = await client.query(
      `SELECT stop_id FROM route_stops WHERE route_id = $1 AND stop_id = $2 LIMIT 1`,
      [trip.route_id, boardingStopId]
    );
    if (!stopCheck.rowCount) {
      throw httpError(400, 'Selected boarding stop does not belong to this trip route.');
    }
    if (dropoffStopId) {
      const dropCheck = await client.query(
        `SELECT stop_id FROM route_stops WHERE route_id = $1 AND stop_id = $2 LIMIT 1`,
        [trip.route_id, dropoffStopId]
      );
      if (!dropCheck.rowCount) {
        throw httpError(400, 'Selected drop-off stop does not belong to this trip route.');
      }
    }

    const existingRes = await client.query(
      `SELECT * FROM trip_attendance WHERE trip_id = $1 AND passenger_allocation_id = $2 FOR UPDATE`,
      [tripId, alloc.id]
    );
    const existing = existingRes.rows[0] || null;
    const oldStatus = existing?.attendance_status || 'EXPECTED';

    if (targetStatus === 'BOARDED' && ['BOARDED', 'DROPPED_OFF'].includes(oldStatus)) {
      throw httpError(409, 'Passenger has already boarded for this trip.');
    }
    if (targetStatus === 'DROPPED_OFF' && oldStatus === 'DROPPED_OFF') {
      throw httpError(409, 'Passenger has already been marked dropped off.');
    }
    if (targetStatus === 'DROPPED_OFF' && !['BOARDED'].includes(oldStatus)) {
      throw httpError(409, 'Passenger must be marked BOARDED before marking DROPPED_OFF.');
    }

    if (existing) {
      const upd = await client.query(
        `UPDATE trip_attendance SET
          attendance_status = $1::varchar,
          boarding_stop_id = $2,
          dropoff_stop_id = COALESCE($3, dropoff_stop_id),
          boarded_at = CASE WHEN $1::varchar = 'BOARDED'::varchar THEN COALESCE(boarded_at, NOW()) ELSE boarded_at END,
          dropped_off_at = CASE WHEN $1::varchar = 'DROPPED_OFF'::varchar THEN COALESCE(dropped_off_at, NOW()) ELSE dropped_off_at END,
          verification_method = $4,
          recorded_by = $5,
          remarks = COALESCE($6, remarks),
          updated_at = NOW()
         WHERE id = $7 RETURNING *`,
        [
          targetStatus,
          boardingStopId,
          dropoffStopId,
          payload.verification_method || 'MANUAL',
          actor.id,
          payload.remarks?.trim() || null,
          existing.id,
        ]
      );
      attendanceRow = upd.rows[0];
    } else {
      const ins = await client.query(
        `INSERT INTO trip_attendance (
          trip_id, passenger_allocation_id, passenger_user_id,
          boarding_stop_id, dropoff_stop_id, attendance_status,
          boarded_at, dropped_off_at, verification_method, recorded_by, remarks
        ) VALUES (
          $1, $2, $3, $4, $5, $6::varchar,
          CASE WHEN $6::varchar = 'BOARDED'::varchar THEN NOW() ELSE NULL END,
          CASE WHEN $6::varchar = 'DROPPED_OFF'::varchar THEN NOW() ELSE NULL END,
          $7, $8, $9
        ) RETURNING *`,
        [
          tripId,
          alloc.id,
          alloc.user_id,
          boardingStopId,
          dropoffStopId,
          targetStatus,
          payload.verification_method || 'MANUAL',
          actor.id,
          payload.remarks?.trim() || null,
        ]
      );
      attendanceRow = ins.rows[0];
    }

    await client.query(
      `INSERT INTO attendance_audit_logs (attendance_id, changed_by, old_status, new_status, reason)
       VALUES ($1, $2, $3, $4, $5)`,
      [attendanceRow.id, actor.id, oldStatus, targetStatus, payload.remarks?.trim() || 'Recorded by operator']
    );

    const categoryMap = {
      BOARDED: 'PASSENGER_BOARDED',
      DROPPED_OFF: 'PASSENGER_DROPPED',
      MISSED_PICKUP: 'MISSED_PICKUP',
    };
    const cat = categoryMap[targetStatus];
    if (cat) {
      const titleMap = {
        PASSENGER_BOARDED: `Boarded ${trip.route_code}`,
        PASSENGER_DROPPED: `Dropped Off (${trip.route_code})`,
        MISSED_PICKUP: `Missed Pickup Alert (${trip.route_code})`,
      };
      const msgMap = {
        PASSENGER_BOARDED: `You have been marked BOARDED on bus ${trip.registration_number} (${trip.route_name}).`,
        PASSENGER_DROPPED: `You have been marked DROPPED OFF from bus ${trip.registration_number}.`,
        MISSED_PICKUP: `You were marked as missed pickup for ${trip.route_name} on ${trip.trip_date}.`,
      };
      const n = await notifyUser(
        {
          userId: alloc.user_id,
          title: titleMap[cat],
          message: msgMap[cat],
          notificationType: cat,
          category: cat,
          referenceType: 'TRIP',
          referenceId: tripId,
          dedupKey: `att-${cat}:${tripId}:${alloc.id}`,
        },
        client
      );
      if (n.notification) postCommit = n;
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  if (postCommit) dispatchPostCommitNotification(postCommit.notification, postCommit.outboxId);
  emitAttendanceEvent(tripId, attendanceRow.passenger_user_id, 'attendance:updated', attendanceRow);
  return attendanceRow;
}

async function correctAttendance(tripId, attendanceId, actor, { attendance_status, reason, remarks }) {
  const nextStatus = String(attendance_status || '').toUpperCase();
  if (!['EXPECTED', 'BOARDED', 'DROPPED_OFF', 'ABSENT', 'MISSED_PICKUP', 'CANCELLED'].includes(nextStatus)) {
    throw httpError(400, 'Invalid attendance status.');
  }
  if (!reason || !String(reason).trim()) {
    throw httpError(400, 'An explanation reason is required to correct an attendance record.');
  }

  const client = await pool.connect();
  let updated;
  try {
    await client.query('BEGIN');
    await authorizeTripActor(tripId, actor, client);

    const existingRes = await client.query(
      `SELECT * FROM trip_attendance WHERE id = $1 AND trip_id = $2 FOR UPDATE`,
      [attendanceId, tripId]
    );
    if (!existingRes.rowCount) throw httpError(404, 'Attendance record not found for this trip.');
    const existing = existingRes.rows[0];

    const upd = await client.query(
      `UPDATE trip_attendance SET
        attendance_status = $1::varchar,
        boarded_at = CASE WHEN $1::varchar = 'BOARDED'::varchar AND boarded_at IS NULL THEN NOW() ELSE boarded_at END,
        dropped_off_at = CASE WHEN $1::varchar = 'DROPPED_OFF'::varchar AND dropped_off_at IS NULL THEN NOW() ELSE dropped_off_at END,
        remarks = COALESCE($2, remarks),
        recorded_by = $3,
        updated_at = NOW()
       WHERE id = $4 RETURNING *`,
      [nextStatus, remarks?.trim() || reason.trim(), actor.id, attendanceId]
    );
    updated = upd.rows[0];

    await client.query(
      `INSERT INTO attendance_audit_logs (attendance_id, changed_by, old_status, new_status, reason)
       VALUES ($1, $2, $3, $4, $5)`,
      [attendanceId, actor.id, existing.attendance_status, nextStatus, reason.trim()]
    );

    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_values, new_values)
       VALUES ($1, 'CORRECT_ATTENDANCE', 'TRIP_ATTENDANCE', $2, $3::jsonb, $4::jsonb)`,
      [
        actor.id,
        attendanceId,
        JSON.stringify({ attendance_status: existing.attendance_status }),
        JSON.stringify({ attendance_status: nextStatus, reason: reason.trim() }),
      ]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  emitAttendanceEvent(tripId, updated.passenger_user_id, 'attendance:updated', updated);
  return updated;
}

/**
 * Verifies a passenger QR pass token against an active trip and records BOARDED or DROPPED_OFF.
 */
async function scanQrPassForTrip(tripId, actor, { token, boarding_stop_id, action = 'BOARD' }) {
  const trip = await authorizeTripActor(tripId, actor);
  const rawToken = String(token || '').trim();
  if (!rawToken) throw httpError(400, 'QR verification token is required.');

  const tokenHash = hashPassToken(rawToken);
  const passRes = await query(
    `SELECT tp.id AS pass_id, tp.pass_number, tp.status AS pass_status, tp.valid_from, tp.valid_until,
            pa.id AS allocation_id, pa.passenger_code, pa.user_id, pa.applicant_type,
            pa.schedule_id, pa.route_id, pa.boarding_stop_id, pa.dropoff_stop_id,
            pa.allocation_status, pa.transport_start_date, pa.transport_end_date,
            u.full_name AS passenger_name
     FROM transport_passes tp
     JOIN passenger_allocations pa ON pa.id = tp.passenger_allocation_id
     JOIN users u ON u.id = tp.user_id
     WHERE tp.verification_token_hash = $1
     LIMIT 1`,
    [tokenHash]
  );

  if (!passRes.rowCount) {
    return { valid: false, result: 'INVALID_QR', message: 'Invalid QR code or unknown transport pass.' };
  }

  const p = passRes.rows[0];
  const today = new Date().toISOString().slice(0, 10);
  const validUntil = formatDateOnly(p.valid_until);
  const validFrom = formatDateOnly(p.valid_from);

  if (p.pass_status === 'REVOKED') {
    return { valid: false, result: 'REVOKED_PASS', message: `Pass ${p.pass_number} is REVOKED.`, pass: p };
  }
  if (p.pass_status === 'SUSPENDED') {
    return { valid: false, result: 'SUSPENDED_PASS', message: `Pass ${p.pass_number} is SUSPENDED.`, pass: p };
  }
  if (p.pass_status === 'EXPIRED' || (validUntil && validUntil < today)) {
    return { valid: false, result: 'EXPIRED_PASS', message: `Pass ${p.pass_number} EXPIRED on ${validUntil}.`, pass: p };
  }
  if (p.pass_status !== 'ACTIVE' || (validFrom && validFrom > today)) {
    return { valid: false, result: 'PENDING_PASS', message: `Pass ${p.pass_number} is not active yet.`, pass: p };
  }

  const startD = formatDateOnly(p.transport_start_date);
  const endD = formatDateOnly(p.transport_end_date);
  const matchesTrip =
    p.allocation_status === 'ACTIVE' &&
    trip.trip_date >= startD &&
    trip.trip_date <= endD &&
    ((trip.schedule_id && p.schedule_id === trip.schedule_id) ||
      (!trip.schedule_id && p.route_id === trip.route_id));

  if (!matchesTrip) {
    return {
      valid: false,
      result: 'NOT_ASSIGNED_TO_TRIP',
      message: `${p.passenger_name} (${p.pass_number}) is not assigned to this trip.`,
      pass: p,
    };
  }

  const targetStatus = String(action).toUpperCase() === 'DROP_OFF' ? 'DROPPED_OFF' : 'BOARDED';
  const existing = await query(
    `SELECT attendance_status FROM trip_attendance WHERE trip_id = $1 AND passenger_allocation_id = $2 LIMIT 1`,
    [tripId, p.allocation_id]
  );
  const curStatus = existing.rows[0]?.attendance_status || 'EXPECTED';
  if (targetStatus === 'BOARDED' && ['BOARDED', 'DROPPED_OFF'].includes(curStatus)) {
    return {
      valid: true,
      result: 'ALREADY_BOARDED',
      message: `${p.passenger_name} is already marked ${curStatus} for this trip.`,
      pass: p,
    };
  }

  const attendance = await recordAttendance(tripId, actor, {
    passenger_allocation_id: p.allocation_id,
    boarding_stop_id: boarding_stop_id || p.boarding_stop_id,
    dropoff_stop_id: p.dropoff_stop_id,
    attendance_status: targetStatus,
    verification_method: 'QR_SCAN',
    remarks: `Verified via QR pass ${p.pass_number}`,
  });

  return {
    valid: true,
    result: targetStatus === 'BOARDED' ? 'BOARDED_SUCCESS' : 'DROPPED_OFF_SUCCESS',
    message: `${p.passenger_name} marked ${targetStatus} via QR pass ${p.pass_number}.`,
    pass: p,
    attendance,
  };
}

/**
 * Operational check for missed pickups: only triggers when a trip has ACTIVE genuine GPS
 * confirming the bus passed the passenger's boarding stop, avoiding false alerts when
 * GPS is missing/stale, trip hasn't started, or passenger already has attendance/cancellation.
 */
async function detectMissedPickups({ tripId = null } = {}) {
  const params = [];
  let tripFilter = '';
  if (tripId) {
    params.push(tripId);
    tripFilter = `AND t.id = $1`;
  }

  const activeTrips = await query(
    `SELECT t.id, t.route_id, t.schedule_id, t.trip_date, r.route_code, r.route_name,
            vcl.latitude, vcl.longitude, vcl.tracking_status
     FROM trips t
     JOIN routes r ON r.id = t.route_id
     JOIN vehicle_current_locations vcl ON vcl.trip_id = t.id
     WHERE t.trip_status = 'IN_PROGRESS'
       AND vcl.tracking_status = 'ACTIVE'
       ${tripFilter}`,
    params
  );

  const alerts = [];
  for (const trip of activeTrips.rows) {
    const stopsRes = await query(
      `SELECT rs.stop_id, rs.stop_sequence, st.stop_name, st.latitude, st.longitude
       FROM route_stops rs JOIN stops st ON st.id = rs.stop_id
       WHERE rs.route_id = $1 AND rs.is_active = TRUE
       ORDER BY rs.stop_sequence ASC`,
      [trip.route_id]
    );
    const stops = stopsRes.rows;
    if (!stops.length) continue;

    let closestIdx = 0;
    let minD = Infinity;
    stops.forEach((s, idx) => {
      const d = haversineKm(trip.latitude, trip.longitude, s.latitude, s.longitude);
      if (d < minD) {
        minD = d;
        closestIdx = idx;
      }
    });
    const currentSeq = stops[closestIdx].stop_sequence;

    const missingRes = await query(
      `SELECT pa.id AS allocation_id, pa.user_id, pa.boarding_stop_id, pa.dropoff_stop_id,
              rs.stop_sequence, st.stop_name, st.latitude, st.longitude, u.full_name
       FROM passenger_allocations pa
       JOIN users u ON u.id = pa.user_id
       JOIN route_stops rs ON rs.route_id = $1 AND rs.stop_id = pa.boarding_stop_id
       JOIN stops st ON st.id = pa.boarding_stop_id
       LEFT JOIN trip_attendance ta ON ta.trip_id = $2 AND ta.passenger_allocation_id = pa.id
       WHERE pa.allocation_status = 'ACTIVE'
         AND $3::date BETWEEN pa.transport_start_date AND pa.transport_end_date
         AND (pa.schedule_id = $4 OR ($4 IS NULL AND pa.route_id = $1))
         AND ta.id IS NULL
         AND rs.stop_sequence < $5`,
      [trip.route_id, trip.id, formatDateOnly(trip.trip_date), trip.schedule_id, currentSeq]
    );

    for (const pax of missingRes.rows) {
      const distFromStopKm = haversineKm(trip.latitude, trip.longitude, pax.latitude, pax.longitude);
      if (distFromStopKm < 0.5) continue; // Bus is still near stop

      const attRes = await query(
        `INSERT INTO trip_attendance (
          trip_id, passenger_allocation_id, passenger_user_id,
          boarding_stop_id, dropoff_stop_id, attendance_status, verification_method, remarks
        ) VALUES ($1, $2, $3, $4, $5, 'MISSED_PICKUP', 'SYSTEM_ALERT', 'Bus passed boarding stop without boarding record')
        ON CONFLICT (trip_id, passenger_allocation_id) DO NOTHING
        RETURNING *`,
        [trip.id, pax.allocation_id, pax.user_id, pax.boarding_stop_id, pax.dropoff_stop_id]
      );

      if (attRes.rowCount) {
        alerts.push(attRes.rows[0]);
        await notifyUser({
          userId: pax.user_id,
          title: `Missed Pickup Alert (${trip.route_code})`,
          message: `The bus passed ${pax.stop_name} without a boarding record for you.`,
          notificationType: 'MISSED_PICKUP',
          category: 'MISSED_PICKUP',
          referenceType: 'TRIP',
          referenceId: trip.id,
          dedupKey: `missed-pickup:${trip.id}:${pax.allocation_id}`,
        });
      }
    }
  }
  return alerts;
}

async function getDriverAttendanceHistory(userId, { page = 1, limit = 20 } = {}) {
  const dpRes = await query(`SELECT id FROM driver_profiles WHERE user_id = $1 LIMIT 1`, [userId]);
  if (!dpRes.rowCount) throw httpError(403, 'Driver profile not found.');
  const dpId = dpRes.rows[0].id;

  const res = await query(
    `SELECT t.id AS trip_id, t.trip_date, t.trip_status, r.route_code, r.route_name, v.registration_number,
            COUNT(ta.id) FILTER (WHERE ta.attendance_status IN ('BOARDED', 'DROPPED_OFF'))::INTEGER AS boarded_count,
            COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'DROPPED_OFF')::INTEGER AS dropped_off_count,
            COUNT(ta.id) FILTER (WHERE ta.attendance_status IN ('ABSENT', 'MISSED_PICKUP'))::INTEGER AS missed_count
     FROM trips t
     JOIN routes r ON r.id = t.route_id
     JOIN vehicles v ON v.id = t.vehicle_id
     LEFT JOIN trip_attendance ta ON ta.trip_id = t.id
     WHERE t.driver_id = $1
     GROUP BY t.id, r.route_code, r.route_name, v.registration_number
     ORDER BY t.trip_date DESC, t.created_at DESC
     LIMIT $2 OFFSET $3`,
    [dpId, limit, (page - 1) * limit]
  );
  return res.rows.map((r) => ({ ...r, trip_date: formatDateOnly(r.trip_date) }));
}

async function getMyAttendance(userId, { page = 1, limit = 25 } = {}) {
  const [listRes, countRes] = await Promise.all([
    query(
      `SELECT ta.*, t.trip_date, t.trip_status, r.route_code, r.route_name,
              v.registration_number, bs.stop_name AS boarding_stop_name, ds.stop_name AS dropoff_stop_name
       FROM trip_attendance ta
       JOIN trips t ON t.id = ta.trip_id
       JOIN routes r ON r.id = t.route_id
       JOIN vehicles v ON v.id = t.vehicle_id
       JOIN stops bs ON bs.id = ta.boarding_stop_id
       LEFT JOIN stops ds ON ds.id = ta.dropoff_stop_id
       WHERE ta.passenger_user_id = $1
       ORDER BY t.trip_date DESC, ta.created_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, (page - 1) * limit]
    ),
    query(`SELECT COUNT(*)::INTEGER AS total FROM trip_attendance WHERE passenger_user_id = $1`, [userId]),
  ]);

  return {
    items: listRes.rows.map((r) => ({ ...r, trip_date: formatDateOnly(r.trip_date) })),
    pagination: {
      page,
      limit,
      total: countRes.rows[0].total,
      total_pages: Math.ceil(countRes.rows[0].total / limit),
    },
  };
}

async function getAdminAttendanceDashboard({ date, routeId, scheduleId, driverId, vehicleId } = {}) {
  const targetDate =
    date || (await query(`SELECT CURRENT_DATE::text AS today`)).rows[0].today;
  const values = [targetDate];
  const where = ['t.trip_date = $1'];
  if (routeId) {
    values.push(routeId);
    where.push(`t.route_id = $${values.length}`);
  }
  if (scheduleId) {
    values.push(scheduleId);
    where.push(`t.schedule_id = $${values.length}`);
  }
  if (driverId) {
    values.push(driverId);
    where.push(`t.driver_id = $${values.length}`);
  }
  if (vehicleId) {
    values.push(vehicleId);
    where.push(`t.vehicle_id = $${values.length}`);
  }

  const tripsRes = await query(
    `SELECT t.id AS trip_id, t.trip_date, t.trip_status, t.scheduled_start_time,
            r.route_code, r.route_name, v.registration_number, u.full_name AS driver_name,
            (
              SELECT COUNT(*)::INTEGER FROM passenger_allocations pa
              WHERE pa.allocation_status = 'ACTIVE'
                AND t.trip_date BETWEEN pa.transport_start_date AND pa.transport_end_date
                AND (pa.schedule_id = t.schedule_id OR (t.schedule_id IS NULL AND pa.route_id = t.route_id))
            ) AS expected_count,
            COUNT(ta.id) FILTER (WHERE ta.attendance_status IN ('BOARDED', 'DROPPED_OFF'))::INTEGER AS boarded_count,
            COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'DROPPED_OFF')::INTEGER AS dropped_off_count,
            COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'ABSENT')::INTEGER AS absent_count,
            COUNT(ta.id) FILTER (WHERE ta.attendance_status = 'MISSED_PICKUP')::INTEGER AS missed_pickup_count
     FROM trips t
     JOIN routes r ON r.id = t.route_id
     JOIN vehicles v ON v.id = t.vehicle_id
     JOIN driver_profiles dp ON dp.id = t.driver_id
     JOIN users u ON u.id = dp.user_id
     LEFT JOIN trip_attendance ta ON ta.trip_id = t.id
     WHERE ${where.join(' AND ')}
     GROUP BY t.id, r.route_code, r.route_name, v.registration_number, u.full_name
     ORDER BY t.scheduled_start_time ASC`,
    values
  );

  const items = tripsRes.rows.map((r) => ({ ...r, trip_date: formatDateOnly(r.trip_date) }));
  const totals = items.reduce(
    (acc, t) => {
      acc.total_trips += 1;
      acc.expected += t.expected_count;
      acc.boarded += t.boarded_count;
      acc.dropped_off += t.dropped_off_count;
      acc.absent += t.absent_count;
      acc.missed_pickup += t.missed_pickup_count;
      if (t.expected_count > 0 && t.boarded_count + t.absent_count + t.missed_pickup_count < t.expected_count) {
        acc.incomplete_trips += 1;
      }
      return acc;
    },
    { total_trips: 0, expected: 0, boarded: 0, dropped_off: 0, absent: 0, missed_pickup: 0, incomplete_trips: 0 }
  );
  totals.completion_rate =
    totals.expected > 0
      ? Math.round(((totals.boarded + totals.absent + totals.missed_pickup) / totals.expected) * 100)
      : 100;

  return { date: targetDate, summary: totals, trips: items };
}

module.exports = {
  registerAttendanceBroadcaster,
  getTripAttendanceRoster,
  recordAttendance,
  correctAttendance,
  scanQrPassForTrip,
  detectMissedPickups,
  getDriverAttendanceHistory,
  getMyAttendance,
  getAdminAttendanceDashboard,
};
