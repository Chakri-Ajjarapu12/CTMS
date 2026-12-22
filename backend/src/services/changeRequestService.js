const { pool, query } = require('../config/database');
const { notifyUser, dispatchPostCommitNotification } = require('./notificationService');
const {
  httpError,
  formatDateOnly,
  validateRouteStopAndSchedule,
  lockScheduleAndCheckCapacity,
  issuePassForAllocation,
} = require('./transportCapacityHelper');

const CHANGE_REQUEST_SELECT = `
  SELECT
    cr.*,
    u.full_name AS applicant_name,
    u.email AS applicant_email,
    pa.passenger_code,
    pa.applicant_type,
    pa.academic_period,
    pa.allocation_status,
    pa.transport_start_date AS current_start_date,
    pa.transport_end_date AS current_end_date,
    cur_r.route_name AS current_route_name,
    cur_r.route_code AS current_route_code,
    cur_bs.stop_name AS current_boarding_stop_name,
    cur_ds.stop_name AS current_dropoff_stop_name,
    cur_s.schedule_name AS current_schedule_name,
    cur_s.schedule_code AS current_schedule_code,
    req_r.route_name AS requested_route_name,
    req_r.route_code AS requested_route_code,
    req_bs.stop_name AS requested_boarding_stop_name,
    req_ds.stop_name AS requested_dropoff_stop_name,
    req_s.schedule_name AS requested_schedule_name,
    req_s.schedule_code AS requested_schedule_code,
    req_s.departure_time AS requested_departure_time,
    sp.student_registration_number,
    st.employee_id AS staff_employee_id,
    rev.full_name AS reviewed_by_name
  FROM transport_change_requests cr
  JOIN passenger_allocations pa ON pa.id = cr.passenger_allocation_id
  JOIN users u ON u.id = cr.user_id
  LEFT JOIN student_profiles sp ON sp.user_id = u.id
  LEFT JOIN staff_profiles st ON st.user_id = u.id
  JOIN routes cur_r ON cur_r.id = pa.route_id
  JOIN stops cur_bs ON cur_bs.id = pa.boarding_stop_id
  LEFT JOIN stops cur_ds ON cur_ds.id = pa.dropoff_stop_id
  JOIN schedules cur_s ON cur_s.id = pa.schedule_id
  JOIN routes req_r ON req_r.id = cr.requested_route_id
  JOIN stops req_bs ON req_bs.id = cr.requested_boarding_stop_id
  LEFT JOIN stops req_ds ON req_ds.id = cr.requested_dropoff_stop_id
  JOIN schedules req_s ON req_s.id = cr.requested_schedule_id
  LEFT JOIN users rev ON rev.id = cr.reviewed_by
`;

function formatChangeRequest(row) {
  if (!row) return null;
  return {
    ...row,
    registration_or_employee_id:
      row.applicant_type === 'STUDENT' ? row.student_registration_number : row.staff_employee_id,
    current_start_date: formatDateOnly(row.current_start_date),
    current_end_date: formatDateOnly(row.current_end_date),
    requested_start_date: formatDateOnly(row.requested_start_date),
    requested_end_date: formatDateOnly(row.requested_end_date),
  };
}

async function createChangeRequest(user, payload) {
  if (!['STUDENT', 'STAFF'].includes(user.role)) {
    throw httpError(403, 'Only students and staff can request transport changes.');
  }

  const client = await pool.connect();
  let createdId;
  let postCommitNotif = null;

  try {
    await client.query('BEGIN');

    const allocRes = await client.query(
      `SELECT * FROM passenger_allocations WHERE id = $1 FOR UPDATE`,
      [payload.passenger_allocation_id]
    );
    if (!allocRes.rowCount) {
      throw httpError(404, 'Passenger allocation not found.');
    }
    const alloc = allocRes.rows[0];
    if (alloc.user_id !== user.id) {
      throw httpError(403, 'You can only request changes for your own transport allocation.');
    }
    if (alloc.allocation_status !== 'ACTIVE') {
      throw httpError(409, 'Only ACTIVE transport allocations can submit route or stop change requests.');
    }

    const effectiveStart = payload.requested_start_date || formatDateOnly(alloc.transport_start_date);
    const effectiveEnd = payload.requested_end_date || formatDateOnly(alloc.transport_end_date);

    await validateRouteStopAndSchedule(client, {
      routeId: payload.requested_route_id,
      boardingStopId: payload.requested_boarding_stop_id,
      dropoffStopId: payload.requested_dropoff_stop_id || null,
      scheduleId: payload.requested_schedule_id,
      startDate: effectiveStart,
      endDate: effectiveEnd,
    });

    const insertRes = await client.query(
      `INSERT INTO transport_change_requests (
        passenger_allocation_id, user_id,
        requested_route_id, requested_boarding_stop_id, requested_dropoff_stop_id,
        requested_schedule_id, requested_start_date, requested_end_date, reason, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PENDING')
      RETURNING *`,
      [
        alloc.id,
        user.id,
        payload.requested_route_id,
        payload.requested_boarding_stop_id,
        payload.requested_dropoff_stop_id || null,
        payload.requested_schedule_id,
        payload.requested_start_date || null,
        payload.requested_end_date || null,
        payload.reason.trim(),
      ]
    );
    createdId = insertRes.rows[0].id;

    const notifRes = await notifyUser(
      {
        userId: user.id,
        title: 'Transport Change Request Submitted',
        message: `Your route/stop change request for ${alloc.passenger_code} has been submitted for review.`,
        notificationType: 'CHANGE_REQUEST_UPDATE',
        referenceType: 'TRANSPORT_CHANGE_REQUEST',
        referenceId: createdId,
        dedupKey: `cr-created:${createdId}`,
      },
      client
    );
    postCommitNotif = notifRes.notification;

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      throw httpError(409, 'You already have a pending change request for this transport allocation.');
    }
    throw err;
  } finally {
    client.release();
  }

  dispatchPostCommitNotification(postCommitNotif);
  const res = await query(`${CHANGE_REQUEST_SELECT} WHERE cr.id = $1`, [createdId]);
  return formatChangeRequest(res.rows[0]);
}

async function getMyChangeRequests(userId) {
  const res = await query(
    `${CHANGE_REQUEST_SELECT} WHERE cr.user_id = $1 ORDER BY cr.created_at DESC`,
    [userId]
  );
  return res.rows.map(formatChangeRequest);
}

async function cancelMyChangeRequest(id, userId) {
  const res = await query(
    `UPDATE transport_change_requests
     SET status = 'CANCELLED', updated_at = NOW()
     WHERE id = $1 AND user_id = $2 AND status = 'PENDING'
     RETURNING *`,
    [id, userId]
  );
  if (!res.rowCount) {
    throw httpError(409, 'Pending change request not found or cannot be cancelled.');
  }
  const full = await query(`${CHANGE_REQUEST_SELECT} WHERE cr.id = $1`, [id]);
  return formatChangeRequest(full.rows[0]);
}

async function listAdminChangeRequests({ status, search, page = 1, limit = 15 } = {}) {
  const values = [];
  const where = [];
  if (status) {
    values.push(String(status).toUpperCase());
    where.push(`cr.status = $${values.length}`);
  }
  if (search) {
    values.push(`%${search.trim()}%`);
    where.push(`(
      u.full_name ILIKE $${values.length}
      OR pa.passenger_code ILIKE $${values.length}
      OR req_r.route_name ILIKE $${values.length}
      OR req_r.route_code ILIKE $${values.length}
    )`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRes = await query(
    `SELECT COUNT(*)::INTEGER AS total
     FROM transport_change_requests cr
     JOIN passenger_allocations pa ON pa.id = cr.passenger_allocation_id
     JOIN users u ON u.id = cr.user_id
     JOIN routes req_r ON req_r.id = cr.requested_route_id
     ${whereSql}`,
    values
  );

  values.push(limit);
  const limitIdx = values.length;
  values.push((page - 1) * limit);
  const offsetIdx = values.length;

  const listRes = await query(
    `${CHANGE_REQUEST_SELECT}
     ${whereSql}
     ORDER BY CASE WHEN cr.status = 'PENDING' THEN 0 ELSE 1 END, cr.created_at DESC
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    values
  );

  return {
    items: listRes.rows.map(formatChangeRequest),
    pagination: {
      page,
      limit,
      total: countRes.rows[0].total,
      total_pages: Math.ceil(countRes.rows[0].total / limit),
    },
  };
}

/**
 * Transactionally approves a transport change request:
 * - Validates target route, stops, and schedule
 * - Checks target schedule capacity (excluding the user's current allocation)
 * - Marks old allocation REPLACED (preserving history)
 * - Revokes old pass and issues a new pass on the new allocation
 */
async function approveChangeRequest(id, adminId, adminNotes = null) {
  const client = await pool.connect();
  const postCommitNotifs = [];

  try {
    await client.query('BEGIN');

    const crRes = await client.query(
      `SELECT * FROM transport_change_requests WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (!crRes.rowCount) throw httpError(404, 'Change request not found.');
    const cr = crRes.rows[0];
    if (cr.status !== 'PENDING') {
      throw httpError(409, `Change request is already ${cr.status}.`);
    }

    const oldAllocRes = await client.query(
      `SELECT * FROM passenger_allocations WHERE id = $1 FOR UPDATE`,
      [cr.passenger_allocation_id]
    );
    if (!oldAllocRes.rowCount) throw httpError(404, 'Original passenger allocation not found.');
    const oldAlloc = oldAllocRes.rows[0];
    if (oldAlloc.allocation_status !== 'ACTIVE') {
      throw httpError(409, 'Original passenger allocation is no longer ACTIVE.');
    }

    const startDate = formatDateOnly(cr.requested_start_date || oldAlloc.transport_start_date);
    const endDate = formatDateOnly(cr.requested_end_date || oldAlloc.transport_end_date);

    // Lock target schedule & vehicle and check capacity (excluding oldAlloc if same schedule)
    const capInfo = await lockScheduleAndCheckCapacity(client, {
      scheduleId: cr.requested_schedule_id,
      startDate,
      endDate,
      excludeAllocationId: oldAlloc.id,
    });

    await validateRouteStopAndSchedule(client, {
      routeId: cr.requested_route_id,
      boardingStopId: cr.requested_boarding_stop_id,
      dropoffStopId: cr.requested_dropoff_stop_id,
      scheduleId: cr.requested_schedule_id,
      startDate,
      endDate,
    });

    // Preserve historical allocation by marking REPLACED, and revoke old active pass
    await client.query(
      `UPDATE passenger_allocations
       SET allocation_status = 'REPLACED',
           deactivation_reason = 'Replaced by approved transport change request',
           updated_at = NOW()
       WHERE id = $1`,
      [oldAlloc.id]
    );

    await client.query(
      `UPDATE transport_passes
       SET status = 'REVOKED',
           revoked_at = NOW(),
           status_reason = 'Replaced following approved route/stop/schedule change request',
           updated_at = NOW()
       WHERE passenger_allocation_id = $1 AND status IN ('ACTIVE', 'PENDING', 'SUSPENDED')`,
      [oldAlloc.id]
    );

    // Create new active allocation preserving application link
    const paxSeqRes = await client.query(`SELECT nextval('seq_passenger_code') AS seq`);
    const newPassengerCode = `PAX-${new Date().getUTCFullYear()}-${String(paxSeqRes.rows[0].seq).padStart(5, '0')}`;

    const newAllocRes = await client.query(
      `INSERT INTO passenger_allocations (
        passenger_code, application_id, user_id, applicant_type, academic_period,
        schedule_id, route_id, boarding_stop_id, dropoff_stop_id, seat_number,
        allocation_status, transport_start_date, transport_end_date, allocated_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ACTIVE', $11, $12, $13)
      RETURNING *`,
      [
        newPassengerCode,
        oldAlloc.application_id,
        oldAlloc.user_id,
        oldAlloc.applicant_type,
        oldAlloc.academic_period,
        cr.requested_schedule_id,
        cr.requested_route_id,
        cr.requested_boarding_stop_id,
        cr.requested_dropoff_stop_id,
        capInfo.nextSeatNumber,
        startDate,
        endDate,
        adminId,
      ]
    );
    const newAlloc = newAllocRes.rows[0];

    const { pass: newPass } = await issuePassForAllocation(client, {
      allocationId: newAlloc.id,
      userId: oldAlloc.user_id,
      validFrom: startDate,
      validUntil: endDate,
      issuedBy: adminId,
    });

    await client.query(
      `UPDATE transport_change_requests
       SET status = 'APPROVED', reviewed_by = $1, reviewed_at = NOW(), admin_notes = $2, updated_at = NOW()
       WHERE id = $3`,
      [adminId, adminNotes?.trim() || null, id]
    );

    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_values, new_values)
       VALUES ($1, 'APPROVE_CHANGE_REQUEST', 'TRANSPORT_CHANGE_REQUEST', $2, $3::jsonb, $4::jsonb)`,
      [
        adminId,
        id,
        JSON.stringify({ old_allocation_id: oldAlloc.id, old_passenger_code: oldAlloc.passenger_code }),
        JSON.stringify({
          new_allocation_id: newAlloc.id,
          new_passenger_code: newPassengerCode,
          new_pass_number: newPass.pass_number,
        }),
      ]
    );

    const n1 = await notifyUser(
      {
        userId: cr.user_id,
        title: 'Transport Change Request Approved',
        message: `Your transport change request was approved. New allocation ${newPassengerCode} (Seat #${capInfo.nextSeatNumber}) and pass ${newPass.pass_number} have been issued.`,
        notificationType: 'CHANGE_REQUEST_UPDATE',
        referenceType: 'TRANSPORT_CHANGE_REQUEST',
        referenceId: id,
        dedupKey: `cr-approved:${id}`,
      },
      client
    );
    if (n1.notification) postCommitNotifs.push(n1.notification);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  postCommitNotifs.forEach(dispatchPostCommitNotification);
  const full = await query(`${CHANGE_REQUEST_SELECT} WHERE cr.id = $1`, [id]);
  return formatChangeRequest(full.rows[0]);
}

async function rejectChangeRequest(id, adminId, adminNotes) {
  if (!adminNotes || !String(adminNotes).trim()) {
    throw httpError(400, 'Please provide a reason for rejecting the change request.');
  }

  const client = await pool.connect();
  let postCommitNotif = null;

  try {
    await client.query('BEGIN');
    const res = await client.query(
      `SELECT * FROM transport_change_requests WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (!res.rowCount) throw httpError(404, 'Change request not found.');
    const cr = res.rows[0];
    if (cr.status !== 'PENDING') {
      throw httpError(409, `Change request is already ${cr.status}.`);
    }

    await client.query(
      `UPDATE transport_change_requests
       SET status = 'REJECTED', reviewed_by = $1, reviewed_at = NOW(), admin_notes = $2, updated_at = NOW()
       WHERE id = $3`,
      [adminId, adminNotes.trim(), id]
    );

    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_values)
       VALUES ($1, 'REJECT_CHANGE_REQUEST', 'TRANSPORT_CHANGE_REQUEST', $2, $3::jsonb)`,
      [adminId, id, JSON.stringify({ status: 'REJECTED', admin_notes: adminNotes.trim() })]
    );

    const notifRes = await notifyUser(
      {
        userId: cr.user_id,
        title: 'Transport Change Request Rejected',
        message: `Your transport change request was declined. Reason: ${adminNotes.trim()}`,
        notificationType: 'CHANGE_REQUEST_UPDATE',
        referenceType: 'TRANSPORT_CHANGE_REQUEST',
        referenceId: id,
        dedupKey: `cr-rejected:${id}`,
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
  const full = await query(`${CHANGE_REQUEST_SELECT} WHERE cr.id = $1`, [id]);
  return formatChangeRequest(full.rows[0]);
}

module.exports = {
  createChangeRequest,
  getMyChangeRequests,
  cancelMyChangeRequest,
  listAdminChangeRequests,
  approveChangeRequest,
  rejectChangeRequest,
};
