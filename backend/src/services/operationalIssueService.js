const { pool, query } = require('../config/database');
const { notifyUser, dispatchPostCommitNotification } = require('./notificationService');

let issueBroadcaster = null;

function registerIssueBroadcaster(fn) {
  issueBroadcaster = typeof fn === 'function' ? fn : null;
}

function emitIssueEvent(tripId, eventName, payload) {
  if (!issueBroadcaster) return;
  try {
    issueBroadcaster(tripId, eventName, payload);
  } catch {
    // non-fatal
  }
}

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

const VALID_ISSUE_TYPES = new Set([
  'TRAFFIC_DELAY',
  'VEHICLE_BREAKDOWN',
  'ROUTE_OBSTRUCTION',
  'ACCIDENT_EMERGENCY',
  'GPS_ISSUE',
  'OTHER',
]);
const VALID_SEVERITIES = new Set(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
const VALID_STATUSES = new Set(['OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED']);

async function reportTripIssue(tripId, userId, body) {
  const issueType = String(body.issue_type || '').toUpperCase();
  const severity = String(body.severity || 'MEDIUM').toUpperCase();
  const description = String(body.description || '').trim();
  const delayMinutes =
    body.delay_minutes !== undefined && body.delay_minutes !== null && body.delay_minutes !== ''
      ? Number.parseInt(body.delay_minutes, 10)
      : null;

  if (!VALID_ISSUE_TYPES.has(issueType)) {
    throw httpError(400, 'Select a valid operational issue type.');
  }
  if (!VALID_SEVERITIES.has(severity)) {
    throw httpError(400, 'Select a valid issue severity.');
  }
  if (description.length < 5) {
    throw httpError(400, 'Issue description must be at least 5 characters.');
  }
  if (delayMinutes !== null && (!Number.isInteger(delayMinutes) || delayMinutes < 0 || delayMinutes > 600)) {
    throw httpError(400, 'Delay minutes must be a non-negative integer.');
  }

  let lat = null;
  let lng = null;
  if (body.latitude !== undefined && body.latitude !== null && body.latitude !== '') {
    lat = Number(body.latitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw httpError(400, 'Invalid latitude.');
  }
  if (body.longitude !== undefined && body.longitude !== null && body.longitude !== '') {
    lng = Number(body.longitude);
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) throw httpError(400, 'Invalid longitude.');
  }

  const client = await pool.connect();
  const postCommit = [];
  let createdIssue;
  let delayApplied = false;

  try {
    await client.query('BEGIN');
    const dpRes = await client.query(`SELECT id FROM driver_profiles WHERE user_id = $1 LIMIT 1`, [userId]);
    if (!dpRes.rowCount) throw httpError(403, 'Driver profile not found.');
    const dpId = dpRes.rows[0].id;

    const tripRes = await client.query(
      `SELECT t.*, r.route_code, r.route_name, v.registration_number
       FROM trips t
       JOIN routes r ON r.id = t.route_id
       JOIN vehicles v ON v.id = t.vehicle_id
       WHERE t.id = $1 FOR UPDATE OF t`,
      [tripId]
    );
    if (!tripRes.rowCount) throw httpError(404, 'Trip not found.');
    const trip = tripRes.rows[0];

    if (trip.driver_id !== dpId) {
      throw httpError(403, 'You can only report issues for trips assigned to you.');
    }
    if (trip.trip_status === 'CANCELLED' || trip.trip_status === 'COMPLETED') {
      throw httpError(409, `Cannot report operational issue on a ${trip.trip_status} trip.`);
    }

    const ins = await client.query(
      `INSERT INTO operational_issues (
        trip_id, driver_id, vehicle_id, issue_type, description, severity, delay_minutes, latitude, longitude, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'OPEN')
      RETURNING *`,
      [tripId, dpId, trip.vehicle_id, issueType, description, severity, delayMinutes, lat, lng]
    );
    createdIssue = ins.rows[0];

    if (issueType === 'TRAFFIC_DELAY' || (delayMinutes !== null && delayMinutes > 0)) {
      delayApplied = true;
      await client.query(
        `UPDATE trips
         SET trip_status = CASE WHEN trip_status IN ('SCHEDULED', 'IN_PROGRESS') THEN 'DELAYED' ELSE trip_status END,
             delay_minutes = COALESCE($1, delay_minutes),
             delay_reason = $2,
             updated_at = NOW()
         WHERE id = $3`,
        [delayMinutes || 15, description, tripId]
      );

      // Notify assigned active passengers without exposing private driver/incident info
      const tripDate =
        trip.trip_date instanceof Date ? trip.trip_date.toISOString().slice(0, 10) : String(trip.trip_date).slice(0, 10);
      const paxRes = await client.query(
        `SELECT DISTINCT pa.user_id
         FROM passenger_allocations pa
         WHERE pa.allocation_status = 'ACTIVE'
           AND $1::date BETWEEN pa.transport_start_date AND pa.transport_end_date
           AND (pa.schedule_id = $2 OR ($2 IS NULL AND pa.route_id = $3))`,
        [tripDate, trip.schedule_id, trip.route_id]
      );
      for (const pax of paxRes.rows) {
        const n = await notifyUser(
          {
            userId: pax.user_id,
            title: `Bus Delay Alert (${trip.route_code})`,
            message: `Bus ${trip.registration_number} on ${trip.route_name} is delayed${delayMinutes ? ` by ~${delayMinutes} minutes` : ''}.`,
            notificationType: 'TRIP_DELAYED',
            category: 'TRIP_DELAYED',
            referenceType: 'TRIP',
            referenceId: tripId,
            dedupKey: `trip-delay:${createdIssue.id}:${pax.user_id}`,
          },
          client
        );
        if (n.notification) postCommit.push(n);
      }
    }

    // Notify Admins
    const adminsRes = await client.query(
      `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.role_name = 'ADMIN' AND u.is_active = TRUE`
    );
    for (const adm of adminsRes.rows) {
      const n = await notifyUser(
        {
          userId: adm.id,
          title: `Operational Issue [${severity}]: ${issueType}`,
          message: `${trip.route_code} (${trip.registration_number}): ${description}`,
          notificationType: 'OPERATIONAL_ALERT',
          category: 'OPERATIONAL_ALERT',
          referenceType: 'OPERATIONAL_ISSUE',
          referenceId: createdIssue.id,
          dedupKey: `issue-admin:${createdIssue.id}:${adm.id}`,
        },
        client
      );
      if (n.notification) postCommit.push(n);
    }

    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_values)
       VALUES ($1, 'REPORT_ISSUE', 'OPERATIONAL_ISSUE', $2, $3::jsonb)`,
      [userId, createdIssue.id, JSON.stringify({ trip_id: tripId, issue_type: issueType, severity })]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  postCommit.forEach((p) => dispatchPostCommitNotification(p.notification, p.outboxId));
  emitIssueEvent(tripId, 'trip:issue:reported', {
    issue_id: createdIssue.id,
    trip_id: tripId,
    issue_type: issueType,
    severity,
    status: 'OPEN',
  });
  if (delayApplied) {
    emitIssueEvent(tripId, 'trip:delayed', {
      trip_id: tripId,
      delay_minutes: delayMinutes || 15,
    });
  }

  return createdIssue;
}

async function listDriverTripIssues(tripId, userId) {
  const dpRes = await query(`SELECT id FROM driver_profiles WHERE user_id = $1 LIMIT 1`, [userId]);
  if (!dpRes.rowCount) throw httpError(403, 'Driver profile not found.');
  const tripCheck = await query(`SELECT driver_id FROM trips WHERE id = $1 LIMIT 1`, [tripId]);
  if (!tripCheck.rowCount) throw httpError(404, 'Trip not found.');
  if (tripCheck.rows[0].driver_id !== dpRes.rows[0].id) {
    throw httpError(403, 'You can only view issues for your assigned trips.');
  }

  const res = await query(
    `SELECT * FROM operational_issues WHERE trip_id = $1 ORDER BY reported_at DESC`,
    [tripId]
  );
  return res.rows;
}

async function listAdminIssues({ status, severity, issueType, page = 1, limit = 20 } = {}) {
  const values = [];
  const where = [];
  if (status) {
    values.push(String(status).toUpperCase());
    where.push(`oi.status = $${values.length}`);
  }
  if (severity) {
    values.push(String(severity).toUpperCase());
    where.push(`oi.severity = $${values.length}`);
  }
  if (issueType) {
    values.push(String(issueType).toUpperCase());
    where.push(`oi.issue_type = $${values.length}`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRes = await query(`SELECT COUNT(*)::INTEGER AS total FROM operational_issues oi ${whereSql}`, values);
  values.push(limit, (page - 1) * limit);

  const listRes = await query(
    `SELECT oi.*, t.trip_date, t.trip_status, r.route_code, r.route_name,
            v.registration_number, u.full_name AS driver_name, resv.full_name AS resolved_by_name
     FROM operational_issues oi
     JOIN trips t ON t.id = oi.trip_id
     JOIN routes r ON r.id = t.route_id
     JOIN vehicles v ON v.id = oi.vehicle_id
     JOIN driver_profiles dp ON dp.id = oi.driver_id
     JOIN users u ON u.id = dp.user_id
     LEFT JOIN users resv ON resv.id = oi.resolved_by
     ${whereSql}
     ORDER BY CASE oi.status WHEN 'OPEN' THEN 0 WHEN 'IN_PROGRESS' THEN 1 WHEN 'ACKNOWLEDGED' THEN 2 ELSE 3 END,
              oi.reported_at DESC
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

async function getAdminIssueById(id) {
  const res = await query(
    `SELECT oi.*, t.trip_date, t.trip_status, r.route_code, r.route_name,
            v.registration_number, u.full_name AS driver_name, dp.user_id AS driver_user_id,
            resv.full_name AS resolved_by_name
     FROM operational_issues oi
     JOIN trips t ON t.id = oi.trip_id
     JOIN routes r ON r.id = t.route_id
     JOIN vehicles v ON v.id = oi.vehicle_id
     JOIN driver_profiles dp ON dp.id = oi.driver_id
     JOIN users u ON u.id = dp.user_id
     LEFT JOIN users resv ON resv.id = oi.resolved_by
     WHERE oi.id = $1 LIMIT 1`,
    [id]
  );
  if (!res.rowCount) throw httpError(404, 'Operational issue not found.');
  return res.rows[0];
}

async function updateIssueStatus(id, adminId, { status, admin_notes }) {
  const nextStatus = String(status || '').toUpperCase();
  if (!VALID_STATUSES.has(nextStatus)) {
    throw httpError(400, 'Invalid issue status.');
  }

  const client = await pool.connect();
  let updated;
  let postCommit = null;
  let driverUserId;

  try {
    await client.query('BEGIN');
    const existingRes = await client.query(
      `SELECT oi.*, dp.user_id AS driver_user_id
       FROM operational_issues oi JOIN driver_profiles dp ON dp.id = oi.driver_id
       WHERE oi.id = $1 FOR UPDATE OF oi`,
      [id]
    );
    if (!existingRes.rowCount) throw httpError(404, 'Operational issue not found.');
    const existing = existingRes.rows[0];
    driverUserId = existing.driver_user_id;

    const isResolved = nextStatus === 'RESOLVED';
    const upd = await client.query(
      `UPDATE operational_issues SET
        status = $1::varchar,
        admin_notes = COALESCE($2, admin_notes),
        resolved_by = CASE WHEN $5::boolean THEN $3 ELSE resolved_by END,
        resolved_at = CASE WHEN $5::boolean THEN NOW() ELSE resolved_at END,
        updated_at = NOW()
       WHERE id = $4 RETURNING *`,
      [nextStatus, admin_notes?.trim() || null, adminId, id, isResolved]
    );
    updated = upd.rows[0];

    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_values, new_values)
       VALUES ($1, 'UPDATE_ISSUE_STATUS', 'OPERATIONAL_ISSUE', $2, $3::jsonb, $4::jsonb)`,
      [adminId, id, JSON.stringify({ status: existing.status }), JSON.stringify({ status: nextStatus })]
    );

    if (nextStatus === 'RESOLVED') {
      const n = await notifyUser(
        {
          userId: driverUserId,
          title: `Operational Issue Resolved`,
          message: `Your reported issue (${existing.issue_type}) has been marked RESOLVED.${admin_notes ? ` Note: ${admin_notes.trim()}` : ''}`,
          notificationType: 'OPERATIONAL_ALERT',
          category: 'OPERATIONAL_ALERT',
          referenceType: 'OPERATIONAL_ISSUE',
          referenceId: id,
          dedupKey: `issue-resolved:${id}`,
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
  if (nextStatus === 'RESOLVED') {
    emitIssueEvent(updated.trip_id, 'trip:issue:resolved', {
      issue_id: id,
      trip_id: updated.trip_id,
      status: 'RESOLVED',
    });
  }
  return getAdminIssueById(id);
}

async function getOperationsDashboardSummary(actor) {
  if (actor.role === 'ADMIN') {
    const res = await query(`
      SELECT
        (SELECT COUNT(*)::INTEGER FROM trips WHERE trip_date = CURRENT_DATE) AS todays_trips,
        (SELECT COUNT(*)::INTEGER FROM operational_issues WHERE status <> 'RESOLVED') AS unresolved_issues,
        (SELECT COUNT(*)::INTEGER FROM operational_issues WHERE status <> 'RESOLVED' AND severity IN ('HIGH', 'CRITICAL')) AS critical_issues,
        (SELECT COUNT(*)::INTEGER FROM trip_attendance ta JOIN trips t ON t.id = ta.trip_id WHERE t.trip_date = CURRENT_DATE AND ta.attendance_status = 'MISSED_PICKUP') AS missed_pickups_today,
        (SELECT COUNT(*)::INTEGER FROM trip_attendance ta JOIN trips t ON t.id = ta.trip_id WHERE t.trip_date = CURRENT_DATE AND ta.attendance_status IN ('BOARDED', 'DROPPED_OFF')) AS boarded_today,
        (SELECT COUNT(*)::INTEGER FROM notifications WHERE user_id = $1 AND is_read = FALSE AND archived_at IS NULL) AS unread_notifications
    `, [actor.id]);
    return res.rows[0];
  }
  const unreadRes = await query(
    `SELECT COUNT(*)::INTEGER AS unread_notifications FROM notifications WHERE user_id = $1 AND is_read = FALSE AND archived_at IS NULL`,
    [actor.id]
  );
  return unreadRes.rows[0];
}

module.exports = {
  registerIssueBroadcaster,
  reportTripIssue,
  listDriverTripIssues,
  listAdminIssues,
  getAdminIssueById,
  updateIssueStatus,
  getOperationsDashboardSummary,
};
