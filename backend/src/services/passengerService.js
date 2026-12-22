const { pool, query } = require('../config/database');
const { notifyUser, dispatchPostCommitNotification } = require('./notificationService');
const {
  httpError,
  formatDateOnly,
  lockScheduleAndCheckCapacity,
} = require('./transportCapacityHelper');

const PASSENGER_SELECT = `
  SELECT
    pa.*,
    u.full_name AS passenger_name,
    u.email AS passenger_email,
    u.phone AS passenger_phone,
    sp.student_registration_number,
    sp.department AS student_department,
    sp.academic_year AS student_academic_year,
    sp.semester AS student_semester,
    st.employee_id AS staff_employee_id,
    st.department AS staff_department,
    st.designation AS staff_designation,
    ta.application_number,
    ta.emergency_contact_name,
    ta.emergency_contact_relationship,
    ta.emergency_contact_phone,
    r.route_name,
    r.route_code,
    bs.stop_name AS boarding_stop_name,
    ds.stop_name AS dropoff_stop_name,
    s.schedule_name,
    s.schedule_code,
    s.departure_time,
    s.estimated_arrival_time,
    v.registration_number AS vehicle_registration,
    v.vehicle_name,
    tp.id AS pass_id,
    tp.pass_number,
    tp.valid_from AS pass_valid_from,
    tp.valid_until AS pass_valid_until,
    CASE
      WHEN tp.status = 'ACTIVE' AND tp.valid_until < CURRENT_DATE THEN 'EXPIRED'
      ELSE tp.status
    END AS pass_status
  FROM passenger_allocations pa
  JOIN users u ON u.id = pa.user_id
  LEFT JOIN student_profiles sp ON sp.user_id = u.id
  LEFT JOIN staff_profiles st ON st.user_id = u.id
  JOIN transport_applications ta ON ta.id = pa.application_id
  JOIN routes r ON r.id = pa.route_id
  JOIN stops bs ON bs.id = pa.boarding_stop_id
  LEFT JOIN stops ds ON ds.id = pa.dropoff_stop_id
  JOIN schedules s ON s.id = pa.schedule_id
  JOIN vehicles v ON v.id = s.vehicle_id
  LEFT JOIN LATERAL (
    SELECT * FROM transport_passes tp2
    WHERE tp2.passenger_allocation_id = pa.id
    ORDER BY tp2.issued_at DESC
    LIMIT 1
  ) tp ON TRUE
`;

function formatPassenger(row) {
  if (!row) return null;
  const isStudent = row.applicant_type === 'STUDENT';
  return {
    ...row,
    registration_or_employee_id: isStudent
      ? row.student_registration_number
      : row.staff_employee_id,
    department: isStudent ? row.student_department : row.staff_department,
    transport_start_date: formatDateOnly(row.transport_start_date),
    transport_end_date: formatDateOnly(row.transport_end_date),
    pass_valid_from: formatDateOnly(row.pass_valid_from),
    pass_valid_until: formatDateOnly(row.pass_valid_until),
  };
}

async function listPassengers({
  search,
  applicantType,
  allocationStatus,
  routeId,
  scheduleId,
  academicPeriod,
  page = 1,
  limit = 15,
} = {}) {
  const values = [];
  const where = [];

  if (applicantType) {
    values.push(String(applicantType).toUpperCase());
    where.push(`pa.applicant_type = $${values.length}`);
  }
  if (allocationStatus) {
    values.push(String(allocationStatus).toUpperCase());
    where.push(`pa.allocation_status = $${values.length}`);
  }
  if (routeId) {
    values.push(routeId);
    where.push(`pa.route_id = $${values.length}`);
  }
  if (scheduleId) {
    values.push(scheduleId);
    where.push(`pa.schedule_id = $${values.length}`);
  }
  if (academicPeriod) {
    values.push(`%${academicPeriod.trim()}%`);
    where.push(`pa.academic_period ILIKE $${values.length}`);
  }
  if (search) {
    values.push(`%${search.trim()}%`);
    where.push(`(
      pa.passenger_code ILIKE $${values.length}
      OR u.full_name ILIKE $${values.length}
      OR u.email ILIKE $${values.length}
      OR sp.student_registration_number ILIKE $${values.length}
      OR st.employee_id ILIKE $${values.length}
      OR r.route_name ILIKE $${values.length}
      OR tp.pass_number ILIKE $${values.length}
    )`);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRes = await query(
    `SELECT COUNT(*)::INTEGER AS total
     FROM passenger_allocations pa
     JOIN users u ON u.id = pa.user_id
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     LEFT JOIN staff_profiles st ON st.user_id = u.id
     JOIN routes r ON r.id = pa.route_id
     LEFT JOIN LATERAL (
       SELECT pass_number FROM transport_passes tp2
       WHERE tp2.passenger_allocation_id = pa.id
       ORDER BY tp2.issued_at DESC LIMIT 1
     ) tp ON TRUE
     ${whereSql}`,
    values
  );

  values.push(limit);
  const limitIdx = values.length;
  values.push((page - 1) * limit);
  const offsetIdx = values.length;

  const listRes = await query(
    `${PASSENGER_SELECT}
     ${whereSql}
     ORDER BY CASE pa.allocation_status WHEN 'ACTIVE' THEN 0 ELSE 1 END, pa.created_at DESC
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    values
  );

  return {
    items: listRes.rows.map(formatPassenger),
    pagination: {
      page,
      limit,
      total: countRes.rows[0].total,
      total_pages: Math.ceil(countRes.rows[0].total / limit),
    },
  };
}

async function getPassengerById(id) {
  const res = await query(`${PASSENGER_SELECT} WHERE pa.id = $1 LIMIT 1`, [id]);
  if (!res.rowCount) throw httpError(404, 'Passenger allocation not found.');
  const passenger = formatPassenger(res.rows[0]);

  const [historyRes, changeReqRes] = await Promise.all([
    query(
      `SELECT pa.id, pa.passenger_code, pa.allocation_status, pa.seat_number, pa.academic_period,
              pa.transport_start_date, pa.transport_end_date, pa.created_at,
              r.route_name, r.route_code, bs.stop_name AS boarding_stop_name, s.schedule_code
       FROM passenger_allocations pa
       JOIN routes r ON r.id = pa.route_id
       JOIN stops bs ON bs.id = pa.boarding_stop_id
       JOIN schedules s ON s.id = pa.schedule_id
       WHERE pa.user_id = $1
       ORDER BY pa.created_at DESC`,
      [passenger.user_id]
    ),
    query(
      `SELECT cr.*, r.route_name AS requested_route_name, r.route_code AS requested_route_code,
              bs.stop_name AS requested_boarding_stop_name, s.schedule_code AS requested_schedule_code
       FROM transport_change_requests cr
       JOIN routes r ON r.id = cr.requested_route_id
       JOIN stops bs ON bs.id = cr.requested_boarding_stop_id
       JOIN schedules s ON s.id = cr.requested_schedule_id
       WHERE cr.user_id = $1
       ORDER BY cr.created_at DESC`,
      [passenger.user_id]
    ),
  ]);

  return {
    ...passenger,
    allocation_history: historyRes.rows.map((h) => ({
      ...h,
      transport_start_date: formatDateOnly(h.transport_start_date),
      transport_end_date: formatDateOnly(h.transport_end_date),
    })),
    change_requests: changeReqRes.rows,
  };
}

async function updatePassengerStatus(id, { status, reason, seat_number }, adminId) {
  const nextStatus = status ? String(status).toUpperCase() : null;
  if (nextStatus && !['ACTIVE', 'SUSPENDED', 'EXPIRED', 'CANCELLED'].includes(nextStatus)) {
    throw httpError(400, 'Invalid passenger allocation status.');
  }

  const client = await pool.connect();
  let postCommitNotif = null;

  try {
    await client.query('BEGIN');
    const existingRes = await client.query(
      `SELECT * FROM passenger_allocations WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (!existingRes.rowCount) throw httpError(404, 'Passenger allocation not found.');
    const existing = existingRes.rows[0];

    if (existing.allocation_status === 'REPLACED') {
      throw httpError(409, 'Historical replaced allocations cannot be modified.');
    }

    const targetStatus = nextStatus || existing.allocation_status;
    let nextSeat = seat_number !== undefined && seat_number !== null ? Number(seat_number) : existing.seat_number;

    if (targetStatus === 'ACTIVE' && existing.allocation_status !== 'ACTIVE') {
      const cap = await lockScheduleAndCheckCapacity(client, {
        scheduleId: existing.schedule_id,
        startDate: formatDateOnly(existing.transport_start_date),
        endDate: formatDateOnly(existing.transport_end_date),
        excludeAllocationId: id,
      });
      if (!nextSeat) nextSeat = cap.nextSeatNumber;
    }

    await client.query(
      `UPDATE passenger_allocations
       SET allocation_status = $1,
           seat_number = $2,
           deactivation_reason = CASE WHEN $1 IN ('SUSPENDED', 'CANCELLED') THEN COALESCE($3, deactivation_reason) ELSE NULL END,
           updated_at = NOW()
       WHERE id = $4`,
      [targetStatus, nextSeat, reason?.trim() || null, id]
    );

    if (targetStatus === 'SUSPENDED') {
      await client.query(
        `UPDATE transport_passes
         SET status = 'SUSPENDED', suspended_at = NOW(), status_reason = $1, updated_at = NOW()
         WHERE passenger_allocation_id = $2 AND status = 'ACTIVE'`,
        [reason?.trim() || 'Passenger allocation suspended by administrator.', id]
      );
    } else if (targetStatus === 'CANCELLED') {
      await client.query(
        `UPDATE transport_passes
         SET status = 'REVOKED', revoked_at = NOW(), status_reason = $1, updated_at = NOW()
         WHERE passenger_allocation_id = $2 AND status IN ('ACTIVE', 'SUSPENDED', 'PENDING')`,
        [reason?.trim() || 'Passenger allocation cancelled by administrator.', id]
      );
    } else if (targetStatus === 'ACTIVE' && existing.allocation_status === 'SUSPENDED') {
      await client.query(
        `UPDATE transport_passes
         SET status = 'ACTIVE', suspended_at = NULL, status_reason = NULL, updated_at = NOW()
         WHERE passenger_allocation_id = $1 AND status = 'SUSPENDED'`,
        [id]
      );
    }

    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_values, new_values)
       VALUES ($1, 'UPDATE_PASSENGER_STATUS', 'PASSENGER_ALLOCATION', $2, $3::jsonb, $4::jsonb)`,
      [
        adminId,
        id,
        JSON.stringify({ allocation_status: existing.allocation_status, seat_number: existing.seat_number }),
        JSON.stringify({ allocation_status: targetStatus, seat_number: nextSeat, reason: reason || null }),
      ]
    );

    if (targetStatus !== existing.allocation_status) {
      const notifRes = await notifyUser(
        {
          userId: existing.user_id,
          title: `Transport Allocation ${targetStatus}`,
          message: `Your passenger allocation (${existing.passenger_code}) status changed to ${targetStatus}.${reason ? ` Note: ${reason.trim()}` : ''}`,
          notificationType: 'PASS_UPDATE',
          referenceType: 'PASSENGER_ALLOCATION',
          referenceId: id,
        },
        client
      );
      postCommitNotif = notifRes.notification;
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23P01') {
      throw httpError(409, 'Cannot activate: user already has another overlapping active allocation.');
    }
    throw err;
  } finally {
    client.release();
  }

  dispatchPostCommitNotification(postCommitNotif);
  return getPassengerById(id);
}

async function getMyPassengers(userId) {
  const res = await query(
    `${PASSENGER_SELECT}
     WHERE pa.user_id = $1
     ORDER BY CASE WHEN pa.allocation_status = 'ACTIVE' THEN 0 ELSE 1 END, pa.created_at DESC`,
    [userId]
  );
  return res.rows.map(formatPassenger);
}

module.exports = {
  listPassengers,
  getPassengerById,
  updatePassengerStatus,
  getMyPassengers,
};
