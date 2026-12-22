const { pool, query } = require('../config/database');
const { sanitizeSpreadsheetCell } = require('../utils/exportFormatters');
const {
  notifyUser,
  dispatchPostCommitNotification,
} = require('./notificationService');
const {
  httpError,
  formatDateOnly,
  validateRouteStopAndSchedule,
  lockScheduleAndCheckCapacity,
  issuePassForAllocation,
} = require('./transportCapacityHelper');

const APPLICATION_SELECT = `
  SELECT
    ta.*,
    u.full_name AS applicant_name,
    u.email AS applicant_email,
    u.phone AS applicant_phone,
    u.profile_image AS applicant_photo,
    sp.student_registration_number,
    sp.department AS student_department,
    sp.academic_year AS student_academic_year,
    sp.semester AS student_semester,
    sp.section AS student_section,
    st.employee_id AS staff_employee_id,
    st.department AS staff_department,
    st.designation AS staff_designation,
    r.route_name,
    r.route_code,
    r.starting_point,
    r.destination,
    r.distance_km,
    r.estimated_duration_minutes,
    bs.stop_name AS boarding_stop_name,
    bs.address AS boarding_stop_address,
    ds.stop_name AS dropoff_stop_name,
    ds.address AS dropoff_stop_address,
    s.schedule_name,
    s.schedule_code,
    s.departure_time,
    s.estimated_arrival_time,
    s.operating_days,
    s.effective_from AS schedule_effective_from,
    s.effective_until AS schedule_effective_until,
    s.passenger_limit,
    v.id AS vehicle_id,
    v.registration_number AS vehicle_registration,
    v.vehicle_name,
    v.seating_capacity,
    rev.full_name AS reviewed_by_name,
    pa.id AS allocation_id,
    pa.passenger_code,
    pa.seat_number,
    pa.allocation_status,
    tp.id AS pass_id,
    tp.pass_number,
    tp.status AS pass_status
  FROM transport_applications ta
  JOIN users u ON u.id = ta.user_id
  LEFT JOIN student_profiles sp ON sp.user_id = u.id
  LEFT JOIN staff_profiles st ON st.user_id = u.id
  JOIN routes r ON r.id = ta.route_id
  JOIN stops bs ON bs.id = ta.boarding_stop_id
  LEFT JOIN stops ds ON ds.id = ta.dropoff_stop_id
  JOIN schedules s ON s.id = ta.schedule_id
  JOIN vehicles v ON v.id = s.vehicle_id
  LEFT JOIN users rev ON rev.id = ta.reviewed_by
  LEFT JOIN passenger_allocations pa ON pa.application_id = ta.id AND pa.allocation_status <> 'REPLACED'
  LEFT JOIN transport_passes tp ON tp.passenger_allocation_id = pa.id AND tp.status IN ('ACTIVE', 'PENDING', 'SUSPENDED')
`;

function formatApplicationRow(row) {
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
    schedule_effective_from: formatDateOnly(row.schedule_effective_from),
    schedule_effective_until: formatDateOnly(row.schedule_effective_until),
  };
}

/**
 * Returns active routes (with ordered active stops) and published/active schedules
 * with live remaining seat capacity for student/staff registration & change requests.
 */
async function getTransportOptions() {
  const [routesRes, stopsRes, schedulesRes] = await Promise.all([
    query(`
      SELECT id, route_name, route_code, starting_point, destination,
             distance_km, estimated_duration_minutes, route_type, description
      FROM routes
      WHERE status = 'ACTIVE' AND is_active = TRUE
      ORDER BY route_code ASC, route_name ASC
    `),
    query(`
      SELECT rs.route_id, rs.stop_id, rs.stop_sequence, rs.distance_from_start_km,
             rs.estimated_arrival_offset_minutes, rs.pickup_enabled, rs.dropoff_enabled,
             s.stop_name, s.stop_code, s.address, s.latitude, s.longitude
      FROM route_stops rs
      JOIN stops s ON s.id = rs.stop_id
      JOIN routes r ON r.id = rs.route_id
      WHERE r.status = 'ACTIVE' AND r.is_active = TRUE
        AND rs.is_active = TRUE AND s.is_active = TRUE
      ORDER BY rs.route_id, rs.stop_sequence ASC
    `),
    query(`
      SELECT s.id, s.schedule_name, s.schedule_code, s.schedule_type, s.route_id,
             s.departure_time, s.estimated_arrival_time, s.operating_days,
             s.effective_from, s.effective_until, s.passenger_limit,
             v.id AS vehicle_id, v.registration_number, v.vehicle_name, v.vehicle_type,
             v.seating_capacity, v.status AS vehicle_status,
             u.full_name AS driver_name,
             COUNT(pa.id) FILTER (
               WHERE pa.allocation_status = 'ACTIVE' AND pa.transport_end_date >= CURRENT_DATE
             )::INTEGER AS active_passengers
      FROM schedules s
      JOIN routes r ON r.id = s.route_id
      JOIN vehicles v ON v.id = s.vehicle_id
      JOIN driver_profiles dp ON dp.id = s.driver_id
      JOIN users u ON u.id = dp.user_id
      LEFT JOIN passenger_allocations pa ON pa.schedule_id = s.id
      WHERE r.status = 'ACTIVE' AND r.is_active = TRUE
        AND s.status IN ('PUBLISHED', 'ACTIVE') AND s.is_active = TRUE
        AND v.status IN ('AVAILABLE', 'ON_TRIP')
      GROUP BY s.id, v.id, u.full_name
      ORDER BY s.departure_time ASC, s.schedule_name ASC
    `),
  ]);

  const stopsByRoute = new Map();
  for (const stop of stopsRes.rows) {
    if (!stopsByRoute.has(stop.route_id)) stopsByRoute.set(stop.route_id, []);
    stopsByRoute.get(stop.route_id).push(stop);
  }

  const routes = routesRes.rows.map((route) => ({
    ...route,
    stops: stopsByRoute.get(route.id) || [],
  }));

  const schedules = schedulesRes.rows.map((sch) => {
    const capacity = sch.passenger_limit
      ? Math.min(Number(sch.passenger_limit), Number(sch.seating_capacity))
      : Number(sch.seating_capacity);
    return {
      ...sch,
      effective_from: formatDateOnly(sch.effective_from),
      effective_until: formatDateOnly(sch.effective_until),
      permitted_capacity: capacity,
      available_seats: Math.max(0, capacity - Number(sch.active_passengers || 0)),
    };
  });

  return { routes, schedules };
}

async function insertHistory(client, { applicationId, fromStatus, toStatus, action, notes, actedBy }) {
  await client.query(
    `INSERT INTO transport_application_history (
      application_id, from_status, to_status, action, notes, acted_by
    ) VALUES ($1, $2, $3, $4, $5, $6)`,
    [applicationId, fromStatus || null, toStatus, action, notes || null, actedBy]
  );
}

async function generateApplicationNumber(client) {
  const seqRes = await client.query(`SELECT nextval('seq_transport_application_number') AS seq`);
  const year = new Date().getUTCFullYear();
  return `APP-${year}-${String(seqRes.rows[0].seq).padStart(5, '0')}`;
}

async function ensureNoDuplicateApplicationOrAllocation(
  client,
  { userId, academicPeriod, startDate, endDate, excludeApplicationId = null, applicationType = 'NEW' }
) {
  const dupParams = [userId, academicPeriod.trim()];
  let excludeSql = '';
  if (excludeApplicationId) {
    dupParams.push(excludeApplicationId);
    excludeSql = `AND id <> $${dupParams.length}`;
  }

  const activeApp = await client.query(
    `SELECT id, application_number, status
     FROM transport_applications
     WHERE user_id = $1
       AND LOWER(academic_period) = LOWER($2)
       AND status IN ('SUBMITTED', 'UNDER_REVIEW', 'WAITLISTED', 'APPROVED')
       ${excludeSql}
     LIMIT 1`,
    dupParams
  );
  if (activeApp.rowCount) {
    throw httpError(
      409,
      `You already have an active or approved application (${activeApp.rows[0].application_number}) for period "${academicPeriod}".`
    );
  }

  // Prevent overlapping active passenger allocations for the requested dates
  const overlapAlloc = await client.query(
    `SELECT id, passenger_code, transport_start_date, transport_end_date
     FROM passenger_allocations
     WHERE user_id = $1
       AND allocation_status = 'ACTIVE'
       AND transport_start_date <= $3
       AND transport_end_date >= $2
     LIMIT 1`,
    [userId, startDate, endDate]
  );
  if (overlapAlloc.rowCount) {
    const row = overlapAlloc.rows[0];
    throw httpError(
      409,
      applicationType === 'RENEWAL'
        ? `Renewal dates overlap your existing active allocation (${row.passenger_code}, valid until ${formatDateOnly(row.transport_end_date)}). Choose a start date after your current validity period.`
        : `You already have an active transport allocation (${row.passenger_code}) covering ${formatDateOnly(row.transport_start_date)} to ${formatDateOnly(row.transport_end_date)}.`
    );
  }
}

async function createApplication(user, payload) {
  if (!['STUDENT', 'STAFF'].includes(user.role)) {
    throw httpError(403, 'Only students and staff can submit transportation applications.');
  }

  const shouldSubmit = Boolean(payload.submit);
  const client = await pool.connect();
  let createdId;
  let postCommitNotif = null;

  try {
    await client.query('BEGIN');

    await validateRouteStopAndSchedule(client, {
      routeId: payload.route_id,
      boardingStopId: payload.boarding_stop_id,
      dropoffStopId: payload.dropoff_stop_id || null,
      scheduleId: payload.schedule_id,
      startDate: payload.transport_start_date,
      endDate: payload.transport_end_date,
    });

    if (shouldSubmit) {
      if (payload.confirmed_accuracy !== true) {
        throw httpError(400, 'Please confirm that your application information is correct before submitting.');
      }
      await ensureNoDuplicateApplicationOrAllocation(client, {
        userId: user.id,
        academicPeriod: payload.academic_period,
        startDate: payload.transport_start_date,
        endDate: payload.transport_end_date,
        applicationType: payload.application_type || 'NEW',
      });
    }

    const appNumber = await generateApplicationNumber(client);
    const initialStatus = shouldSubmit ? 'SUBMITTED' : 'DRAFT';

    const insertRes = await client.query(
      `INSERT INTO transport_applications (
        application_number, user_id, applicant_type, academic_period, application_type,
        renewed_from_application_id, renewed_from_allocation_id,
        route_id, boarding_stop_id, dropoff_stop_id, schedule_id,
        transport_start_date, transport_end_date,
        special_requirements, additional_notes,
        supporting_document_name, supporting_document_url,
        emergency_contact_name, emergency_contact_relationship, emergency_contact_phone,
        confirmed_accuracy, status, submitted_at
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7,
        $8, $9, $10, $11,
        $12, $13,
        $14, $15,
        $16, $17,
        $18, $19, $20,
        $21, $22, CASE WHEN $23::boolean THEN NOW() ELSE NULL END
      ) RETURNING *`,
      [
        appNumber,
        user.id,
        user.role,
        payload.academic_period.trim(),
        payload.application_type || 'NEW',
        payload.renewed_from_application_id || null,
        payload.renewed_from_allocation_id || null,
        payload.route_id,
        payload.boarding_stop_id,
        payload.dropoff_stop_id || null,
        payload.schedule_id,
        payload.transport_start_date,
        payload.transport_end_date,
        payload.special_requirements?.trim() || null,
        payload.additional_notes?.trim() || null,
        payload.supporting_document_name?.trim() || null,
        payload.supporting_document_url?.trim() || null,
        payload.emergency_contact_name.trim(),
        payload.emergency_contact_relationship.trim(),
        payload.emergency_contact_phone.trim(),
        Boolean(payload.confirmed_accuracy),
        initialStatus,
        shouldSubmit,
      ]
    );

    createdId = insertRes.rows[0].id;
    await insertHistory(client, {
      applicationId: createdId,
      fromStatus: null,
      toStatus: initialStatus,
      action: shouldSubmit ? 'CREATED_AND_SUBMITTED' : 'DRAFT_CREATED',
      notes: shouldSubmit ? 'Application submitted by applicant.' : 'Application saved as draft.',
      actedBy: user.id,
    });

    if (shouldSubmit) {
      const notifRes = await notifyUser(
        {
          userId: user.id,
          title: `Application ${appNumber} Submitted`,
          message: `Your transportation application (${appNumber}) has been submitted and is awaiting administrator review.`,
          notificationType: 'APPLICATION_UPDATE',
          referenceType: 'TRANSPORT_APPLICATION',
          referenceId: createdId,
          dedupKey: `app-submitted:${createdId}`,
        },
        client
      );
      postCommitNotif = notifRes.notification;
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      throw httpError(409, 'An active application already exists for this academic period.');
    }
    throw err;
  } finally {
    client.release();
  }

  dispatchPostCommitNotification(postCommitNotif);
  return getApplicationById(createdId, user);
}

async function updateApplication(id, user, payload) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existingRes = await client.query(
      `SELECT * FROM transport_applications WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (!existingRes.rowCount) throw httpError(404, 'Transport application not found.');
    const existing = existingRes.rows[0];

    if (existing.user_id !== user.id) {
      throw httpError(403, 'You can only update your own transport applications.');
    }
    const canEditInfoRequest =
      ['SUBMITTED', 'UNDER_REVIEW'].includes(existing.status) && Boolean(existing.info_request_note);
    if (existing.status !== 'DRAFT' && !canEditInfoRequest) {
      throw httpError(
        409,
        `Applications in ${existing.status} status cannot be modified by the applicant.`
      );
    }

    const merged = {
      academic_period: payload.academic_period ?? existing.academic_period,
      route_id: payload.route_id ?? existing.route_id,
      boarding_stop_id: payload.boarding_stop_id ?? existing.boarding_stop_id,
      dropoff_stop_id:
        payload.dropoff_stop_id === undefined ? existing.dropoff_stop_id : payload.dropoff_stop_id || null,
      schedule_id: payload.schedule_id ?? existing.schedule_id,
      transport_start_date:
        payload.transport_start_date ?? formatDateOnly(existing.transport_start_date),
      transport_end_date: payload.transport_end_date ?? formatDateOnly(existing.transport_end_date),
      special_requirements:
        payload.special_requirements === undefined
          ? existing.special_requirements
          : payload.special_requirements?.trim() || null,
      additional_notes:
        payload.additional_notes === undefined
          ? existing.additional_notes
          : payload.additional_notes?.trim() || null,
      supporting_document_name:
        payload.supporting_document_name === undefined
          ? existing.supporting_document_name
          : payload.supporting_document_name?.trim() || null,
      supporting_document_url:
        payload.supporting_document_url === undefined
          ? existing.supporting_document_url
          : payload.supporting_document_url?.trim() || null,
      emergency_contact_name: payload.emergency_contact_name ?? existing.emergency_contact_name,
      emergency_contact_relationship:
        payload.emergency_contact_relationship ?? existing.emergency_contact_relationship,
      emergency_contact_phone: payload.emergency_contact_phone ?? existing.emergency_contact_phone,
      confirmed_accuracy:
        payload.confirmed_accuracy === undefined
          ? existing.confirmed_accuracy
          : Boolean(payload.confirmed_accuracy),
    };

    await validateRouteStopAndSchedule(client, {
      routeId: merged.route_id,
      boardingStopId: merged.boarding_stop_id,
      dropoffStopId: merged.dropoff_stop_id,
      scheduleId: merged.schedule_id,
      startDate: merged.transport_start_date,
      endDate: merged.transport_end_date,
    });

    await client.query(
      `UPDATE transport_applications SET
        academic_period = $1, route_id = $2, boarding_stop_id = $3, dropoff_stop_id = $4,
        schedule_id = $5, transport_start_date = $6, transport_end_date = $7,
        special_requirements = $8, additional_notes = $9,
        supporting_document_name = $10, supporting_document_url = $11,
        emergency_contact_name = $12, emergency_contact_relationship = $13,
        emergency_contact_phone = $14, confirmed_accuracy = $15, updated_at = NOW()
      WHERE id = $16`,
      [
        merged.academic_period.trim(),
        merged.route_id,
        merged.boarding_stop_id,
        merged.dropoff_stop_id,
        merged.schedule_id,
        merged.transport_start_date,
        merged.transport_end_date,
        merged.special_requirements,
        merged.additional_notes,
        merged.supporting_document_name,
        merged.supporting_document_url,
        merged.emergency_contact_name.trim(),
        merged.emergency_contact_relationship.trim(),
        merged.emergency_contact_phone.trim(),
        merged.confirmed_accuracy,
        id,
      ]
    );

    await insertHistory(client, {
      applicationId: id,
      fromStatus: existing.status,
      toStatus: existing.status,
      action: canEditInfoRequest ? 'ADDITIONAL_INFO_PROVIDED' : 'DRAFT_UPDATED',
      notes: 'Applicant updated application details.',
      actedBy: user.id,
    });

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return getApplicationById(id, user);
}

async function submitApplication(id, user, payload = {}) {
  const client = await pool.connect();
  let postCommitNotif = null;
  try {
    await client.query('BEGIN');
    const existingRes = await client.query(
      `SELECT * FROM transport_applications WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (!existingRes.rowCount) throw httpError(404, 'Transport application not found.');
    const existing = existingRes.rows[0];

    if (existing.user_id !== user.id) {
      throw httpError(403, 'You can only submit your own applications.');
    }
    if (existing.status !== 'DRAFT') {
      throw httpError(409, `Application is already ${existing.status}.`);
    }

    const confirmed =
      payload.confirmed_accuracy !== undefined
        ? Boolean(payload.confirmed_accuracy)
        : Boolean(existing.confirmed_accuracy);
    if (!confirmed) {
      throw httpError(400, 'Please confirm that all application information is accurate before submitting.');
    }

    await validateRouteStopAndSchedule(client, {
      routeId: existing.route_id,
      boardingStopId: existing.boarding_stop_id,
      dropoffStopId: existing.dropoff_stop_id,
      scheduleId: existing.schedule_id,
      startDate: formatDateOnly(existing.transport_start_date),
      endDate: formatDateOnly(existing.transport_end_date),
    });

    await ensureNoDuplicateApplicationOrAllocation(client, {
      userId: user.id,
      academicPeriod: existing.academic_period,
      startDate: formatDateOnly(existing.transport_start_date),
      endDate: formatDateOnly(existing.transport_end_date),
      excludeApplicationId: id,
      applicationType: existing.application_type,
    });

    await client.query(
      `UPDATE transport_applications
       SET status = 'SUBMITTED', confirmed_accuracy = TRUE, submitted_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [id]
    );

    await insertHistory(client, {
      applicationId: id,
      fromStatus: 'DRAFT',
      toStatus: 'SUBMITTED',
      action: 'SUBMITTED',
      notes: 'Application submitted for review.',
      actedBy: user.id,
    });

    const notifRes = await notifyUser(
      {
        userId: user.id,
        title: `Application ${existing.application_number} Submitted`,
        message: `Your transport application (${existing.application_number}) has been submitted for administrative review.`,
        notificationType: existing.application_type === 'RENEWAL' ? 'RENEWAL_UPDATE' : 'APPLICATION_UPDATE',
        referenceType: 'TRANSPORT_APPLICATION',
        referenceId: id,
        dedupKey: `app-submitted:${id}`,
      },
      client
    );
    postCommitNotif = notifRes.notification;

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      throw httpError(409, 'An active application already exists for this academic period.');
    }
    throw err;
  } finally {
    client.release();
  }

  dispatchPostCommitNotification(postCommitNotif);
  return getApplicationById(id, user);
}

async function cancelMyApplication(id, user, reason = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query(`SELECT * FROM transport_applications WHERE id = $1 FOR UPDATE`, [id]);
    if (!res.rowCount) throw httpError(404, 'Transport application not found.');
    const existing = res.rows[0];
    if (existing.user_id !== user.id) {
      throw httpError(403, 'You can only cancel your own transport applications.');
    }
    if (!['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'WAITLISTED'].includes(existing.status)) {
      throw httpError(409, `Applications in ${existing.status} status cannot be cancelled here.`);
    }

    await client.query(
      `UPDATE transport_applications SET status = 'CANCELLED', updated_at = NOW() WHERE id = $1`,
      [id]
    );
    await insertHistory(client, {
      applicationId: id,
      fromStatus: existing.status,
      toStatus: 'CANCELLED',
      action: 'CANCELLED_BY_APPLICANT',
      notes: reason?.trim() || 'Cancelled by applicant.',
      actedBy: user.id,
    });
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  return getApplicationById(id, user);
}

async function getMyApplications(userId, { status, type, page = 1, limit = 20 } = {}) {
  const values = [userId];
  const where = ['ta.user_id = $1'];
  if (status) {
    values.push(String(status).toUpperCase());
    where.push(`ta.status = $${values.length}`);
  }
  if (type) {
    values.push(String(type).toUpperCase());
    where.push(`ta.application_type = $${values.length}`);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const countRes = await query(
    `SELECT COUNT(*)::INTEGER AS total FROM transport_applications ta ${whereSql}`,
    values
  );
  values.push(limit);
  const limitIdx = values.length;
  values.push((page - 1) * limit);
  const offsetIdx = values.length;

  const listRes = await query(
    `${APPLICATION_SELECT} ${whereSql} ORDER BY ta.created_at DESC LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    values
  );

  return {
    items: listRes.rows.map(formatApplicationRow),
    pagination: {
      page,
      limit,
      total: countRes.rows[0].total,
      total_pages: Math.ceil(countRes.rows[0].total / limit),
    },
  };
}

async function getApplicationById(id, actor) {
  const res = await query(`${APPLICATION_SELECT} WHERE ta.id = $1 LIMIT 1`, [id]);
  if (!res.rowCount) throw httpError(404, 'Transport application not found.');
  const app = formatApplicationRow(res.rows[0]);

  if (actor.role !== 'ADMIN' && app.user_id !== actor.id) {
    throw httpError(403, 'You do not have permission to view this transport application.');
  }

  const [historyRes, stopsRes, capRes] = await Promise.all([
    query(
      `SELECT h.*, u.full_name AS acted_by_name, r.role_name AS acted_by_role
       FROM transport_application_history h
       JOIN users u ON u.id = h.acted_by
       JOIN roles r ON r.id = u.role_id
       WHERE h.application_id = $1
       ORDER BY h.created_at DESC`,
      [id]
    ),
    query(
      `SELECT rs.stop_sequence, rs.distance_from_start_km, rs.estimated_arrival_offset_minutes,
              rs.pickup_enabled, rs.dropoff_enabled, s.id AS stop_id, s.stop_name, s.address
       FROM route_stops rs
       JOIN stops s ON s.id = rs.stop_id
       WHERE rs.route_id = $1
       ORDER BY rs.stop_sequence ASC`,
      [app.route_id]
    ),
    query(
      `SELECT COUNT(*)::INTEGER AS active_passengers
       FROM passenger_allocations
       WHERE schedule_id = $1
         AND allocation_status = 'ACTIVE'
         AND transport_start_date <= $3
         AND transport_end_date >= $2`,
      [app.schedule_id, app.transport_start_date, app.transport_end_date]
    ),
  ]);

  const permittedCapacity = app.passenger_limit
    ? Math.min(Number(app.passenger_limit), Number(app.seating_capacity))
    : Number(app.seating_capacity);
  const activeCount = capRes.rows[0].active_passengers;

  return {
    ...app,
    route_stops: stopsRes.rows,
    history: historyRes.rows,
    capacity_summary: {
      permitted_capacity: permittedCapacity,
      active_passengers: activeCount,
      available_seats: Math.max(0, permittedCapacity - activeCount),
    },
  };
}

function buildAdminFilterClause({
  status,
  applicantType,
  department,
  routeId,
  scheduleId,
  academicPeriod,
  applicationType,
  dateFrom,
  dateTo,
  search,
}) {
  const values = [];
  const where = [];
  if (status) {
    values.push(String(status).toUpperCase());
    where.push(`ta.status = $${values.length}`);
  }
  if (applicantType) {
    values.push(String(applicantType).toUpperCase());
    where.push(`ta.applicant_type = $${values.length}`);
  }
  if (department) {
    values.push(`%${department.trim()}%`);
    where.push(`(sp.department ILIKE $${values.length} OR st.department ILIKE $${values.length})`);
  }
  if (routeId) {
    values.push(routeId);
    where.push(`ta.route_id = $${values.length}`);
  }
  if (scheduleId) {
    values.push(scheduleId);
    where.push(`ta.schedule_id = $${values.length}`);
  }
  if (academicPeriod) {
    values.push(`%${academicPeriod.trim()}%`);
    where.push(`ta.academic_period ILIKE $${values.length}`);
  }
  if (applicationType) {
    values.push(String(applicationType).toUpperCase());
    where.push(`ta.application_type = $${values.length}`);
  }
  if (dateFrom) {
    values.push(dateFrom);
    where.push(`COALESCE(ta.submitted_at::date, ta.created_at::date) >= $${values.length}`);
  }
  if (dateTo) {
    values.push(dateTo);
    where.push(`COALESCE(ta.submitted_at::date, ta.created_at::date) <= $${values.length}`);
  }
  if (search) {
    values.push(`%${search.trim()}%`);
    where.push(`(
      ta.application_number ILIKE $${values.length}
      OR u.full_name ILIKE $${values.length}
      OR u.email ILIKE $${values.length}
      OR sp.student_registration_number ILIKE $${values.length}
      OR st.employee_id ILIKE $${values.length}
      OR r.route_name ILIKE $${values.length}
      OR r.route_code ILIKE $${values.length}
    )`);
  }

  return {
    values,
    whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '',
  };
}

async function listAdminApplications(filters = {}) {
  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 15));
  const { values, whereSql } = buildAdminFilterClause(filters);

  const countRes = await query(
    `SELECT COUNT(*)::INTEGER AS total
     FROM transport_applications ta
     JOIN users u ON u.id = ta.user_id
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     LEFT JOIN staff_profiles st ON st.user_id = u.id
     JOIN routes r ON r.id = ta.route_id
     ${whereSql}`,
    values
  );

  const statsRes = await query(`
    SELECT
      COUNT(*)::INTEGER AS total,
      COUNT(*) FILTER (WHERE status = 'SUBMITTED')::INTEGER AS submitted,
      COUNT(*) FILTER (WHERE status = 'UNDER_REVIEW')::INTEGER AS under_review,
      COUNT(*) FILTER (WHERE status = 'APPROVED')::INTEGER AS approved,
      COUNT(*) FILTER (WHERE status = 'REJECTED')::INTEGER AS rejected,
      COUNT(*) FILTER (WHERE status = 'WAITLISTED')::INTEGER AS waitlisted
    FROM transport_applications
  `);

  values.push(limit);
  const limitIdx = values.length;
  values.push((page - 1) * limit);
  const offsetIdx = values.length;

  const listRes = await query(
    `${APPLICATION_SELECT}
     ${whereSql}
     ORDER BY
       CASE ta.status
         WHEN 'SUBMITTED' THEN 0
         WHEN 'UNDER_REVIEW' THEN 1
         WHEN 'WAITLISTED' THEN 2
         ELSE 3
       END,
       COALESCE(ta.submitted_at, ta.created_at) DESC
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    values
  );

  return {
    items: listRes.rows.map(formatApplicationRow),
    stats: statsRes.rows[0],
    pagination: {
      page,
      limit,
      total: countRes.rows[0].total,
      total_pages: Math.ceil(countRes.rows[0].total / limit),
    },
  };
}

async function exportAdminApplicationsCsv(filters = {}) {
  const { values, whereSql } = buildAdminFilterClause(filters);
  const res = await query(
    `${APPLICATION_SELECT} ${whereSql} ORDER BY ta.created_at DESC LIMIT 2000`,
    values
  );
  const rows = res.rows.map(formatApplicationRow);
  const escapeCsv = (val) => `"${sanitizeSpreadsheetCell(val).replace(/"/g, '""')}"`;
  const headers = [
    'Application Number',
    'Type',
    'Category',
    'Applicant Name',
    'ID Number',
    'Department',
    'Route',
    'Boarding Stop',
    'Drop-off Stop',
    'Schedule',
    'Academic Period',
    'Start Date',
    'End Date',
    'Status',
    'Submitted At',
  ];
  const lines = [headers.map(escapeCsv).join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.application_number,
        r.application_type,
        r.applicant_type,
        r.applicant_name,
        r.registration_or_employee_id,
        r.department,
        `${r.route_code} - ${r.route_name}`,
        r.boarding_stop_name,
        r.dropoff_stop_name || '',
        `${r.schedule_code} (${r.departure_time})`,
        r.academic_period,
        r.transport_start_date,
        r.transport_end_date,
        r.status,
        r.submitted_at ? new Date(r.submitted_at).toISOString() : '',
      ]
        .map(escapeCsv)
        .join(',')
    );
  }
  return lines.join('\n');
}

async function markUnderReview(id, adminId, adminNotes = null) {
  const client = await pool.connect();
  let postCommitNotif = null;
  try {
    await client.query('BEGIN');
    const res = await client.query(`SELECT * FROM transport_applications WHERE id = $1 FOR UPDATE`, [id]);
    if (!res.rowCount) throw httpError(404, 'Transport application not found.');
    const app = res.rows[0];

    if (!['SUBMITTED', 'WAITLISTED'].includes(app.status)) {
      throw httpError(409, `Cannot mark application in ${app.status} status as UNDER_REVIEW.`);
    }

    await client.query(
      `UPDATE transport_applications
       SET status = 'UNDER_REVIEW',
           admin_notes = COALESCE($1, admin_notes),
           reviewed_by = $2,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $3`,
      [adminNotes?.trim() || null, adminId, id]
    );

    await insertHistory(client, {
      applicationId: id,
      fromStatus: app.status,
      toStatus: 'UNDER_REVIEW',
      action: 'MOVED_TO_UNDER_REVIEW',
      notes: adminNotes?.trim() || 'Application moved to review by administrator.',
      actedBy: adminId,
    });

    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_values, new_values)
       VALUES ($1, 'UNDER_REVIEW', 'TRANSPORT_APPLICATION', $2, $3::jsonb, $4::jsonb)`,
      [adminId, id, JSON.stringify({ status: app.status }), JSON.stringify({ status: 'UNDER_REVIEW' })]
    );

    const notifRes = await notifyUser(
      {
        userId: app.user_id,
        title: `Application ${app.application_number} Under Review`,
        message: `Your transportation application (${app.application_number}) is currently under review by the transport office.`,
        notificationType: app.application_type === 'RENEWAL' ? 'RENEWAL_UPDATE' : 'APPLICATION_UPDATE',
        referenceType: 'TRANSPORT_APPLICATION',
        referenceId: id,
        dedupKey: `app-review:${id}`,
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
  return getApplicationById(id, { role: 'ADMIN', id: adminId });
}

async function requestAdditionalInfo(id, adminId, note) {
  if (!note || !String(note).trim()) {
    throw httpError(400, 'Please enter the details needed from the applicant.');
  }
  const client = await pool.connect();
  let postCommitNotif = null;
  try {
    await client.query('BEGIN');
    const res = await client.query(`SELECT * FROM transport_applications WHERE id = $1 FOR UPDATE`, [id]);
    if (!res.rowCount) throw httpError(404, 'Transport application not found.');
    const app = res.rows[0];
    if (!['SUBMITTED', 'UNDER_REVIEW', 'WAITLISTED'].includes(app.status)) {
      throw httpError(409, `Cannot request additional info for ${app.status} application.`);
    }

    const nextStatus = app.status === 'SUBMITTED' ? 'UNDER_REVIEW' : app.status;
    await client.query(
      `UPDATE transport_applications
       SET status = $1, info_request_note = $2, reviewed_by = $3, reviewed_at = NOW(), updated_at = NOW()
       WHERE id = $4`,
      [nextStatus, note.trim(), adminId, id]
    );
    await insertHistory(client, {
      applicationId: id,
      fromStatus: app.status,
      toStatus: nextStatus,
      action: 'INFO_REQUESTED',
      notes: note.trim(),
      actedBy: adminId,
    });
    const notifRes = await notifyUser(
      {
        userId: app.user_id,
        title: `Action Needed: Application ${app.application_number}`,
        message: `Transport office requested additional information: ${note.trim()}`,
        notificationType: 'APPLICATION_UPDATE',
        referenceType: 'TRANSPORT_APPLICATION',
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
  return getApplicationById(id, { role: 'ADMIN', id: adminId });
}

/**
 * Transaction-safe application approval with row-level locks on application, schedule, and vehicle.
 * Prevents concurrent over-allocation, creates passenger_allocation, and issues digital transport_pass.
 */
async function approveApplication(id, adminId, adminNotes = null) {
  const client = await pool.connect();
  const postCommitNotifs = [];

  try {
    await client.query('BEGIN');

    // 1. Lock the application row exclusively
    const appRes = await client.query(
      `SELECT * FROM transport_applications WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (!appRes.rowCount) {
      throw httpError(404, 'Transport application not found.');
    }
    const app = appRes.rows[0];

    if (!['SUBMITTED', 'UNDER_REVIEW', 'WAITLISTED'].includes(app.status)) {
      throw httpError(409, `Application cannot be approved from ${app.status} status.`);
    }

    const startDate = formatDateOnly(app.transport_start_date);
    const endDate = formatDateOnly(app.transport_end_date);

    // 2. Lock schedule & vehicle rows and verify capacity atomically
    const capInfo = await lockScheduleAndCheckCapacity(client, {
      scheduleId: app.schedule_id,
      startDate,
      endDate,
    });

    // 3. Re-validate route, stops, and schedule eligibility
    await validateRouteStopAndSchedule(client, {
      routeId: app.route_id,
      boardingStopId: app.boarding_stop_id,
      dropoffStopId: app.dropoff_stop_id,
      scheduleId: app.schedule_id,
      startDate,
      endDate,
    });

    // 4. Expire any past-due ACTIVE allocation for the same user if its end date has already passed
    await client.query(
      `UPDATE passenger_allocations
       SET allocation_status = 'EXPIRED', updated_at = NOW()
       WHERE user_id = $1 AND allocation_status = 'ACTIVE' AND transport_end_date < CURRENT_DATE`,
      [app.user_id]
    );

    // 5. Check user doesn't have an overlapping active allocation
    const userOverlap = await client.query(
      `SELECT id, passenger_code FROM passenger_allocations
       WHERE user_id = $1 AND allocation_status = 'ACTIVE'
         AND transport_start_date <= $3 AND transport_end_date >= $2
       LIMIT 1`,
      [app.user_id, startDate, endDate]
    );
    if (userOverlap.rowCount) {
      throw httpError(
        409,
        `Applicant already holds an active passenger allocation (${userOverlap.rows[0].passenger_code}) overlapping this period.`
      );
    }

    // 6. Approve application
    await client.query(
      `UPDATE transport_applications
       SET status = 'APPROVED',
           waitlist_position = NULL,
           admin_notes = COALESCE($1, admin_notes),
           reviewed_by = $2,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $3`,
      [adminNotes?.trim() || null, adminId, id]
    );

    // 7. Create passenger allocation
    const paxSeqRes = await client.query(`SELECT nextval('seq_passenger_code') AS seq`);
    const passengerCode = `PAX-${new Date().getUTCFullYear()}-${String(paxSeqRes.rows[0].seq).padStart(5, '0')}`;

    const allocRes = await client.query(
      `INSERT INTO passenger_allocations (
        passenger_code, application_id, user_id, applicant_type, academic_period,
        schedule_id, route_id, boarding_stop_id, dropoff_stop_id, seat_number,
        allocation_status, transport_start_date, transport_end_date, allocated_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ACTIVE', $11, $12, $13)
      RETURNING *`,
      [
        passengerCode,
        id,
        app.user_id,
        app.applicant_type,
        app.academic_period,
        app.schedule_id,
        app.route_id,
        app.boarding_stop_id,
        app.dropoff_stop_id,
        capInfo.nextSeatNumber,
        startDate,
        endDate,
        adminId,
      ]
    );
    const allocation = allocRes.rows[0];

    // 8. Issue digital transport pass
    const { pass } = await issuePassForAllocation(client, {
      allocationId: allocation.id,
      userId: app.user_id,
      validFrom: startDate,
      validUntil: endDate,
      issuedBy: adminId,
    });

    // 9. History & Audit log
    await insertHistory(client, {
      applicationId: id,
      fromStatus: app.status,
      toStatus: 'APPROVED',
      action: 'APPROVED_AND_PASS_ISSUED',
      notes: `Allocated seat #${capInfo.nextSeatNumber} (${passengerCode}) and issued pass ${pass.pass_number}.${adminNotes ? ` Note: ${adminNotes.trim()}` : ''}`,
      actedBy: adminId,
    });

    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_values, new_values)
       VALUES ($1, 'APPROVE', 'TRANSPORT_APPLICATION', $2, $3::jsonb, $4::jsonb)`,
      [
        adminId,
        id,
        JSON.stringify({ status: app.status }),
        JSON.stringify({
          status: 'APPROVED',
          passenger_code: passengerCode,
          seat_number: capInfo.nextSeatNumber,
          pass_number: pass.pass_number,
        }),
      ]
    );

    // 10. Idempotent notifications (Approval + Pass Issued)
    const isRenewal = app.application_type === 'RENEWAL';
    const n1 = await notifyUser(
      {
        userId: app.user_id,
        title: isRenewal
          ? `Transport Renewal ${app.application_number} Approved`
          : `Transport Application ${app.application_number} Approved`,
        message: `Your application has been approved! Seat #${capInfo.nextSeatNumber} assigned on schedule ${capInfo.schedule.schedule_code}.`,
        notificationType: isRenewal ? 'RENEWAL_UPDATE' : 'APPLICATION_UPDATE',
        referenceType: 'TRANSPORT_APPLICATION',
        referenceId: id,
        dedupKey: `app-approved:${id}`,
      },
      client
    );
    const n2 = await notifyUser(
      {
        userId: app.user_id,
        title: `Digital Transport Pass ${pass.pass_number} Issued`,
        message: `Your digital pass ${pass.pass_number} is active from ${startDate} to ${endDate}.`,
        notificationType: 'PASS_UPDATE',
        referenceType: 'TRANSPORT_PASS',
        referenceId: pass.id,
        dedupKey: `pass-issued:${pass.id}`,
      },
      client
    );
    if (n1.notification) postCommitNotifs.push(n1.notification);
    if (n2.notification) postCommitNotifs.push(n2.notification);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23P01') {
      throw httpError(409, 'Applicant already has an overlapping active passenger allocation.');
    }
    throw err;
  } finally {
    client.release();
  }

  postCommitNotifs.forEach(dispatchPostCommitNotification);
  return getApplicationById(id, { role: 'ADMIN', id: adminId });
}

async function rejectApplication(id, adminId, { rejection_reason, admin_notes } = {}) {
  if (!rejection_reason || !String(rejection_reason).trim()) {
    throw httpError(400, 'A rejection reason is required when rejecting an application.', [
      { field: 'rejection_reason', message: 'Rejection reason is required.' },
    ]);
  }

  const client = await pool.connect();
  let postCommitNotif = null;

  try {
    await client.query('BEGIN');
    const res = await client.query(`SELECT * FROM transport_applications WHERE id = $1 FOR UPDATE`, [id]);
    if (!res.rowCount) throw httpError(404, 'Transport application not found.');
    const app = res.rows[0];

    if (!['SUBMITTED', 'UNDER_REVIEW', 'WAITLISTED'].includes(app.status)) {
      throw httpError(409, `Cannot reject application in ${app.status} status.`);
    }

    await client.query(
      `UPDATE transport_applications
       SET status = 'REJECTED',
           rejection_reason = $1,
           waitlist_position = NULL,
           admin_notes = COALESCE($2, admin_notes),
           reviewed_by = $3,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $4`,
      [rejection_reason.trim(), admin_notes?.trim() || null, adminId, id]
    );

    await insertHistory(client, {
      applicationId: id,
      fromStatus: app.status,
      toStatus: 'REJECTED',
      action: 'REJECTED',
      notes: rejection_reason.trim(),
      actedBy: adminId,
    });

    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_values, new_values)
       VALUES ($1, 'REJECT', 'TRANSPORT_APPLICATION', $2, $3::jsonb, $4::jsonb)`,
      [
        adminId,
        id,
        JSON.stringify({ status: app.status }),
        JSON.stringify({ status: 'REJECTED', rejection_reason: rejection_reason.trim() }),
      ]
    );

    const isRenewal = app.application_type === 'RENEWAL';
    const notifRes = await notifyUser(
      {
        userId: app.user_id,
        title: isRenewal
          ? `Transport Renewal ${app.application_number} Rejected`
          : `Transport Application ${app.application_number} Rejected`,
        message: `Your application was not approved. Reason: ${rejection_reason.trim()}`,
        notificationType: isRenewal ? 'RENEWAL_UPDATE' : 'APPLICATION_UPDATE',
        referenceType: 'TRANSPORT_APPLICATION',
        referenceId: id,
        dedupKey: `app-rejected:${id}`,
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
  return getApplicationById(id, { role: 'ADMIN', id: adminId });
}

async function waitlistApplication(id, adminId, { waitlist_note, waitlist_position, admin_notes } = {}) {
  const client = await pool.connect();
  let postCommitNotif = null;

  try {
    await client.query('BEGIN');
    const res = await client.query(`SELECT * FROM transport_applications WHERE id = $1 FOR UPDATE`, [id]);
    if (!res.rowCount) throw httpError(404, 'Transport application not found.');
    const app = res.rows[0];

    if (!['SUBMITTED', 'UNDER_REVIEW'].includes(app.status)) {
      throw httpError(409, `Cannot waitlist application in ${app.status} status.`);
    }

    let position = waitlist_position ? Number.parseInt(waitlist_position, 10) : null;
    if (!position) {
      const maxPosRes = await client.query(
        `SELECT COALESCE(MAX(waitlist_position), 0) + 1 AS next_pos
         FROM transport_applications
         WHERE schedule_id = $1 AND status = 'WAITLISTED'`,
        [app.schedule_id]
      );
      position = maxPosRes.rows[0].next_pos;
    }

    await client.query(
      `UPDATE transport_applications
       SET status = 'WAITLISTED',
           waitlist_note = $1,
           waitlist_position = $2,
           admin_notes = COALESCE($3, admin_notes),
           reviewed_by = $4,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $5`,
      [waitlist_note?.trim() || null, position, admin_notes?.trim() || null, adminId, id]
    );

    await insertHistory(client, {
      applicationId: id,
      fromStatus: app.status,
      toStatus: 'WAITLISTED',
      action: 'WAITLISTED',
      notes: `Waitlist position #${position}${waitlist_note ? ` — ${waitlist_note.trim()}` : ''}`,
      actedBy: adminId,
    });

    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_values, new_values)
       VALUES ($1, 'WAITLIST', 'TRANSPORT_APPLICATION', $2, $3::jsonb, $4::jsonb)`,
      [
        adminId,
        id,
        JSON.stringify({ status: app.status }),
        JSON.stringify({ status: 'WAITLISTED', waitlist_position: position }),
      ]
    );

    const notifRes = await notifyUser(
      {
        userId: app.user_id,
        title: `Application ${app.application_number} Waitlisted`,
        message: `Your application has been placed on the waitlist (Position #${position}).${waitlist_note ? ` Note: ${waitlist_note.trim()}` : ''}`,
        notificationType: 'APPLICATION_UPDATE',
        referenceType: 'TRANSPORT_APPLICATION',
        referenceId: id,
        dedupKey: `app-waitlisted:${id}`,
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
  return getApplicationById(id, { role: 'ADMIN', id: adminId });
}

/**
 * Creates (and optionally submits) a transport renewal application reusing an existing
 * approved application or allocation while preventing overlapping active allocations.
 */
async function renewApplication(sourceApplicationId, user, payload) {
  if (!['STUDENT', 'STAFF'].includes(user.role)) {
    throw httpError(403, 'Only students and staff can apply for transport renewal.');
  }

  const sourceRes = await query(
    `SELECT ta.*, pa.id AS current_allocation_id
     FROM transport_applications ta
     LEFT JOIN passenger_allocations pa ON pa.application_id = ta.id AND pa.allocation_status = 'ACTIVE'
     WHERE ta.id = $1 LIMIT 1`,
    [sourceApplicationId]
  );
  if (!sourceRes.rowCount) {
    throw httpError(404, 'Original transport application not found.');
  }
  const source = sourceRes.rows[0];
  if (source.user_id !== user.id) {
    throw httpError(403, 'You can only renew your own transportation.');
  }
  if (source.status !== 'APPROVED') {
    throw httpError(409, 'Only approved applications can be renewed.');
  }

  return createApplication(user, {
    academic_period: payload.academic_period,
    route_id: payload.route_id || source.route_id,
    boarding_stop_id: payload.boarding_stop_id || source.boarding_stop_id,
    dropoff_stop_id:
      payload.dropoff_stop_id === undefined ? source.dropoff_stop_id : payload.dropoff_stop_id,
    schedule_id: payload.schedule_id || source.schedule_id,
    transport_start_date: payload.transport_start_date,
    transport_end_date: payload.transport_end_date,
    special_requirements: payload.special_requirements ?? source.special_requirements,
    additional_notes: payload.additional_notes ?? source.additional_notes,
    emergency_contact_name: payload.emergency_contact_name || source.emergency_contact_name,
    emergency_contact_relationship:
      payload.emergency_contact_relationship || source.emergency_contact_relationship,
    emergency_contact_phone: payload.emergency_contact_phone || source.emergency_contact_phone,
    confirmed_accuracy: payload.confirmed_accuracy,
    submit: payload.submit !== false,
    application_type: 'RENEWAL',
    renewed_from_application_id: source.id,
    renewed_from_allocation_id: source.current_allocation_id || null,
  });
}

async function getMyRenewals(userId) {
  return getMyApplications(userId, { type: 'RENEWAL', page: 1, limit: 50 });
}

module.exports = {
  getTransportOptions,
  createApplication,
  updateApplication,
  submitApplication,
  cancelMyApplication,
  getMyApplications,
  getApplicationById,
  listAdminApplications,
  exportAdminApplicationsCsv,
  markUnderReview,
  requestAdditionalInfo,
  approveApplication,
  rejectApplication,
  waitlistApplication,
  renewApplication,
  getMyRenewals,
};
