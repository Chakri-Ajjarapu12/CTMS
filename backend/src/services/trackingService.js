const { pool, query } = require('../config/database');
const { validateLocationPayload, validateTrackingSettingsPayload, httpError } = require('../validators/trackingValidator');
const { haversineKm, calculateTripEta } = require('./etaService');
const { notifyUser, dispatchPostCommitNotification } = require('./notificationService');
const logger = require('../utils/logger');

let trackingBroadcaster = null;

/**
 * Registers Socket.IO broadcaster callback from socket.js.
 */
function registerTrackingBroadcaster(fn) {
  trackingBroadcaster = typeof fn === 'function' ? fn : null;
}

function broadcastEvent(tripId, eventName, payload) {
  if (!trackingBroadcaster) return;
  try {
    trackingBroadcaster(tripId, eventName, payload);
  } catch (err) {
    logger.warn('Failed to broadcast tracking event.', { eventName, message: err.message });
  }
}

function formatDateOnly(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

async function getSettings() {
  const res = await query(`SELECT * FROM tracking_settings WHERE id = 1 LIMIT 1`);
  return (
    res.rows[0] || {
      id: 1,
      update_interval_seconds: 8,
      stale_threshold_seconds: 60,
      retention_days: 30,
      min_distance_meters: 10,
      max_accuracy_meters: 150,
      allow_driver_pause: true,
      eta_directions_cache_seconds: 45,
    }
  );
}

async function updateSettings(body, adminId) {
  validateTrackingSettingsPayload(body);
  const current = await getSettings();
  const res = await query(
    `UPDATE tracking_settings SET
      update_interval_seconds = COALESCE($1, update_interval_seconds),
      stale_threshold_seconds = COALESCE($2, stale_threshold_seconds),
      retention_days = COALESCE($3, retention_days),
      min_distance_meters = COALESCE($4, min_distance_meters),
      max_accuracy_meters = COALESCE($5, max_accuracy_meters),
      allow_driver_pause = COALESCE($6, allow_driver_pause),
      eta_directions_cache_seconds = COALESCE($7, eta_directions_cache_seconds),
      updated_by = $8,
      updated_at = NOW()
     WHERE id = 1
     RETURNING *`,
    [
      body.update_interval_seconds ?? current.update_interval_seconds,
      body.stale_threshold_seconds ?? current.stale_threshold_seconds,
      body.retention_days ?? current.retention_days,
      body.min_distance_meters ?? current.min_distance_meters,
      body.max_accuracy_meters ?? current.max_accuracy_meters,
      body.allow_driver_pause !== undefined ? body.allow_driver_pause : current.allow_driver_pause,
      body.eta_directions_cache_seconds ?? current.eta_directions_cache_seconds,
      adminId,
    ]
  );

  await query(
    `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_values, new_values)
     VALUES ($1, 'UPDATE_SETTINGS', 'TRACKING_SETTINGS', '1', $2::jsonb, $3::jsonb)`,
    [adminId, JSON.stringify(current), JSON.stringify(res.rows[0])]
  );

  return res.rows[0];
}

async function getTripWithRelations(tripId) {
  const res = await query(
    `SELECT t.*,
            r.route_name, r.route_code, r.starting_point, r.destination, r.distance_km,
            r.estimated_duration_minutes, r.route_geometry,
            v.registration_number, v.vehicle_name, v.vehicle_type, v.seating_capacity, v.status AS vehicle_status,
            dp.user_id AS driver_user_id, dp.employee_id AS driver_employee_id,
            u.full_name AS driver_name,
            s.schedule_name, s.schedule_code, s.departure_time, s.estimated_arrival_time,
            tts.id AS session_id, tts.tracking_status, tts.started_at, tts.paused_at,
            tts.resumed_at, tts.stopped_at, tts.last_location_at, tts.interruption_count,
            tts.total_updates_count
     FROM trips t
     JOIN routes r ON r.id = t.route_id
     JOIN vehicles v ON v.id = t.vehicle_id
     JOIN driver_profiles dp ON dp.id = t.driver_id
     JOIN users u ON u.id = dp.user_id
     LEFT JOIN schedules s ON s.id = t.schedule_id
     LEFT JOIN trip_tracking_sessions tts ON tts.trip_id = t.id
     WHERE t.id = $1 LIMIT 1`,
    [tripId]
  );
  if (!res.rowCount) throw httpError(404, 'Trip not found.');
  const trip = res.rows[0];

  const stopsRes = await query(
    `SELECT rs.stop_id, rs.stop_sequence, rs.distance_from_start_km, rs.estimated_arrival_offset_minutes,
            rs.pickup_enabled, rs.dropoff_enabled,
            st.stop_name, st.stop_code, st.address, st.latitude, st.longitude
     FROM route_stops rs
     JOIN stops st ON st.id = rs.stop_id
     WHERE rs.route_id = $1 AND rs.is_active = TRUE
     ORDER BY rs.stop_sequence ASC`,
    [trip.route_id]
  );

  return {
    ...trip,
    trip_date: formatDateOnly(trip.trip_date),
    tracking_status: trip.tracking_status || 'NOT_STARTED',
    stops: stopsRes.rows,
  };
}

async function resolveDriverProfile(userId) {
  const res = await query(
    `SELECT id, user_id, employee_id, employment_status FROM driver_profiles WHERE user_id = $1 LIMIT 1`,
    [userId]
  );
  if (!res.rowCount) throw httpError(403, 'Driver profile not found.');
  return res.rows[0];
}

async function getDriverAssignedTrips(userId) {
  const dp = await resolveDriverProfile(userId);
  const res = await query(
    `SELECT t.id, t.trip_date, t.scheduled_start_time, t.scheduled_end_time,
            t.actual_start_time, t.actual_end_time, t.trip_status, t.delay_minutes,
            r.id AS route_id, r.route_name, r.route_code, r.starting_point, r.destination,
            v.id AS vehicle_id, v.registration_number, v.vehicle_name,
            s.schedule_name, s.schedule_code,
            COALESCE(tts.tracking_status, 'NOT_STARTED') AS tracking_status,
            tts.last_location_at, tts.total_updates_count
     FROM trips t
     JOIN routes r ON r.id = t.route_id
     JOIN vehicles v ON v.id = t.vehicle_id
     LEFT JOIN schedules s ON s.id = t.schedule_id
     LEFT JOIN trip_tracking_sessions tts ON tts.trip_id = t.id
     WHERE t.driver_id = $1
       AND t.trip_status IN ('SCHEDULED', 'IN_PROGRESS', 'DELAYED')
     ORDER BY CASE t.trip_status WHEN 'IN_PROGRESS' THEN 0 WHEN 'DELAYED' THEN 1 ELSE 2 END,
              t.trip_date ASC, t.scheduled_start_time ASC`,
    [dp.id]
  );
  return res.rows.map((row) => ({ ...row, trip_date: formatDateOnly(row.trip_date) }));
}

async function startTracking(tripId, userId) {
  const dp = await resolveDriverProfile(userId);
  const client = await pool.connect();
  let session;
  let trip;

  try {
    await client.query('BEGIN');
    const tripRes = await client.query(`SELECT * FROM trips WHERE id = $1 FOR UPDATE`, [tripId]);
    if (!tripRes.rowCount) throw httpError(404, 'Trip not found.');
    trip = tripRes.rows[0];

    if (trip.driver_id !== dp.id) {
      throw httpError(403, 'You can only start tracking for trips assigned to you.');
    }
    if (!['SCHEDULED', 'DELAYED', 'IN_PROGRESS'].includes(trip.trip_status)) {
      throw httpError(409, `Cannot start tracking for a trip in ${trip.trip_status} status.`);
    }

    const vehRes = await client.query(`SELECT id, status, registration_number FROM vehicles WHERE id = $1 FOR UPDATE`, [
      trip.vehicle_id,
    ]);
    if (!['AVAILABLE', 'ON_TRIP'].includes(vehRes.rows[0]?.status)) {
      throw httpError(409, `Assigned vehicle ${vehRes.rows[0]?.registration_number || ''} is unavailable.`);
    }

    if (trip.trip_status !== 'IN_PROGRESS') {
      await client.query(
        `UPDATE trips SET trip_status = 'IN_PROGRESS', actual_start_time = COALESCE(actual_start_time, NOW()), updated_at = NOW()
         WHERE id = $1`,
        [tripId]
      );
    }

    await client.query(
      `UPDATE vehicles SET status = 'ON_TRIP', updated_at = NOW() WHERE id = $1 AND status = 'AVAILABLE'`,
      [trip.vehicle_id]
    );

    const sessionRes = await client.query(
      `INSERT INTO trip_tracking_sessions (
        trip_id, driver_id, vehicle_id, tracking_status, started_at, paused_at, stopped_at
      ) VALUES ($1, $2, $3, 'ACTIVE', NOW(), NULL, NULL)
      ON CONFLICT (trip_id) DO UPDATE SET
        tracking_status = 'ACTIVE',
        started_at = COALESCE(trip_tracking_sessions.started_at, NOW()),
        resumed_at = CASE WHEN trip_tracking_sessions.tracking_status IN ('PAUSED', 'STALE', 'CONNECTION_LOST') THEN NOW() ELSE trip_tracking_sessions.resumed_at END,
        paused_at = NULL,
        stopped_at = NULL,
        updated_at = NOW()
      RETURNING *`,
      [tripId, dp.id, trip.vehicle_id]
    );
    session = sessionRes.rows[0];

    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_values)
       VALUES ($1, 'START_TRACKING', 'TRIP', $2, $3::jsonb)`,
      [userId, tripId, JSON.stringify({ tracking_status: 'ACTIVE', vehicle_id: trip.vehicle_id })]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const detail = await getTripWithRelations(tripId);
  broadcastEvent(tripId, 'tracking:started', {
    trip_id: tripId,
    vehicle_id: detail.vehicle_id,
    route_id: detail.route_id,
    tracking_status: 'ACTIVE',
    started_at: session.started_at,
  });
  return detail;
}

async function pauseTracking(tripId, userId, reason = null) {
  const settings = await getSettings();
  if (!settings.allow_driver_pause) {
    throw httpError(403, 'Pausing GPS location sharing is disabled by administrator settings.');
  }
  const dp = await resolveDriverProfile(userId);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const sessRes = await client.query(
      `SELECT * FROM trip_tracking_sessions WHERE trip_id = $1 FOR UPDATE`,
      [tripId]
    );
    if (!sessRes.rowCount) throw httpError(404, 'Tracking session has not started for this trip.');
    const sess = sessRes.rows[0];
    if (sess.driver_id !== dp.id) throw httpError(403, 'You can only pause your own assigned trip.');
    if (!['ACTIVE', 'STALE'].includes(sess.tracking_status)) {
      throw httpError(409, `Cannot pause tracking from ${sess.tracking_status} state.`);
    }

    await client.query(
      `UPDATE trip_tracking_sessions
       SET tracking_status = 'PAUSED', paused_at = NOW(), last_interruption_reason = COALESCE($1, last_interruption_reason), updated_at = NOW()
       WHERE id = $2`,
      [reason?.trim() || 'Paused by driver', sess.id]
    );
    await client.query(
      `UPDATE vehicle_current_locations SET tracking_status = 'PAUSED', updated_at = NOW() WHERE trip_id = $1`,
      [tripId]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  broadcastEvent(tripId, 'tracking:paused', { trip_id: tripId, tracking_status: 'PAUSED', reason });
  return getTripWithRelations(tripId);
}

async function resumeTracking(tripId, userId) {
  const dp = await resolveDriverProfile(userId);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const sessRes = await client.query(
      `SELECT * FROM trip_tracking_sessions WHERE trip_id = $1 FOR UPDATE`,
      [tripId]
    );
    if (!sessRes.rowCount) throw httpError(404, 'Tracking session has not started for this trip.');
    const sess = sessRes.rows[0];
    if (sess.driver_id !== dp.id) throw httpError(403, 'You can only resume your own assigned trip.');
    if (!['PAUSED', 'STALE', 'CONNECTION_LOST'].includes(sess.tracking_status)) {
      throw httpError(409, `Cannot resume tracking from ${sess.tracking_status} state.`);
    }

    await client.query(
      `UPDATE trip_tracking_sessions
       SET tracking_status = 'ACTIVE', resumed_at = NOW(), paused_at = NULL, updated_at = NOW()
       WHERE id = $1`,
      [sess.id]
    );
    await client.query(
      `UPDATE vehicle_current_locations SET tracking_status = 'ACTIVE', updated_at = NOW() WHERE trip_id = $1`,
      [tripId]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  broadcastEvent(tripId, 'tracking:resumed', { trip_id: tripId, tracking_status: 'ACTIVE' });
  return getTripWithRelations(tripId);
}

async function stopTracking(tripId, userId, { complete_trip = true, reason = null } = {}) {
  const dp = await resolveDriverProfile(userId);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const tripRes = await client.query(`SELECT * FROM trips WHERE id = $1 FOR UPDATE`, [tripId]);
    if (!tripRes.rowCount) throw httpError(404, 'Trip not found.');
    const trip = tripRes.rows[0];
    if (trip.driver_id !== dp.id) {
      throw httpError(403, 'You can only stop tracking for trips assigned to you.');
    }

    await client.query(
      `INSERT INTO trip_tracking_sessions (
        trip_id, driver_id, vehicle_id, tracking_status, stopped_at, last_interruption_reason
      ) VALUES ($1, $2, $3, 'COMPLETED', NOW(), $4)
      ON CONFLICT (trip_id) DO UPDATE SET
        tracking_status = 'COMPLETED',
        stopped_at = NOW(),
        last_interruption_reason = COALESCE($4, trip_tracking_sessions.last_interruption_reason),
        updated_at = NOW()`,
      [tripId, dp.id, trip.vehicle_id, reason?.trim() || null]
    );

    if (complete_trip !== false && ['IN_PROGRESS', 'SCHEDULED', 'DELAYED'].includes(trip.trip_status)) {
      await client.query(
        `UPDATE trips SET trip_status = 'COMPLETED', actual_end_time = NOW(), updated_at = NOW() WHERE id = $1`,
        [tripId]
      );

      const otherActive = await client.query(
        `SELECT id FROM trips WHERE vehicle_id = $1 AND id <> $2 AND trip_status = 'IN_PROGRESS' LIMIT 1`,
        [trip.vehicle_id, tripId]
      );
      if (!otherActive.rowCount) {
        await client.query(
          `UPDATE vehicles SET status = 'AVAILABLE', updated_at = NOW() WHERE id = $1 AND status = 'ON_TRIP'`,
          [trip.vehicle_id]
        );
      }
    }

    await client.query(
      `UPDATE vehicle_current_locations SET tracking_status = 'COMPLETED', updated_at = NOW() WHERE trip_id = $1`,
      [tripId]
    );

    await client.query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_values)
       VALUES ($1, 'STOP_TRACKING', 'TRIP', $2, $3::jsonb)`,
      [userId, tripId, JSON.stringify({ tracking_status: 'COMPLETED', complete_trip })]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  broadcastEvent(tripId, 'tracking:stopped', { trip_id: tripId, tracking_status: 'COMPLETED' });
  return getTripWithRelations(tripId);
}

/**
 * Validates and persists a genuine GPS location update from the assigned driver.
 * Prevents forged vehicle/driver IDs, out-of-order timestamps, and stationary duplicates.
 */
async function recordLocationUpdate(tripId, userId, rawPayload) {
  const payload = validateLocationPayload(rawPayload);
  const dp = await resolveDriverProfile(userId);
  const settings = await getSettings();
  const client = await pool.connect();

  let savedUpdate = null;
  let ignoredReason = null;

  try {
    await client.query('BEGIN');

    const tripRes = await client.query(`SELECT * FROM trips WHERE id = $1 FOR UPDATE`, [tripId]);
    if (!tripRes.rowCount) throw httpError(404, 'Trip not found.');
    const trip = tripRes.rows[0];

    if (trip.driver_id !== dp.id) {
      throw httpError(403, 'You cannot report GPS locations for a trip assigned to another driver.');
    }
    if (payload.driver_id && payload.driver_id !== dp.id) {
      throw httpError(403, 'Driver ID mismatch.');
    }
    if (payload.vehicle_id && payload.vehicle_id !== trip.vehicle_id) {
      throw httpError(403, 'Vehicle ID does not match the trip vehicle assignment.');
    }
    if (!['IN_PROGRESS', 'SCHEDULED', 'DELAYED'].includes(trip.trip_status)) {
      throw httpError(409, `Cannot accept GPS updates for a ${trip.trip_status} trip.`);
    }

    const sessRes = await client.query(
      `SELECT * FROM trip_tracking_sessions WHERE trip_id = $1 FOR UPDATE`,
      [tripId]
    );
    if (!sessRes.rowCount) {
      throw httpError(409, 'Tracking has not been started for this trip.');
    }
    const sess = sessRes.rows[0];
    if (sess.tracking_status === 'PAUSED') {
      throw httpError(409, 'Tracking is paused. Resume tracking before sending location updates.');
    }
    if (sess.tracking_status === 'COMPLETED') {
      throw httpError(409, 'Tracking session has already ended.');
    }

    // Check current location for out-of-order or duplicate suppression
    const curRes = await client.query(
      `SELECT * FROM vehicle_current_locations WHERE vehicle_id = $1 LIMIT 1`,
      [trip.vehicle_id]
    );
    const cur = curRes.rows[0];
    const incomingTimeMs = new Date(payload.device_timestamp).getTime();

    if (cur && cur.trip_id === tripId) {
      const curTimeMs = new Date(cur.device_timestamp).getTime();
      if (incomingTimeMs < curTimeMs) {
        ignoredReason = 'OUT_OF_ORDER';
      } else if (incomingTimeMs === curTimeMs) {
        ignoredReason = 'DUPLICATE_TIMESTAMP';
      } else {
        const distMeters = haversineKm(cur.latitude, cur.longitude, payload.latitude, payload.longitude) * 1000;
        const elapsedSec = (new Date().getTime() - new Date(cur.received_at).getTime()) / 1000;
        if (
          distMeters < Number(settings.min_distance_meters) &&
          elapsedSec < Number(settings.update_interval_seconds)
        ) {
          ignoredReason = 'UNCHANGED_POSITION';
        }
      }
    }

    if (ignoredReason) {
      await client.query('COMMIT');
      return { accepted: false, ignored: true, reason: ignoredReason, location: cur || null };
    }

    const insertRes = await client.query(
      `INSERT INTO trip_locations (
        trip_id, vehicle_id, driver_id, tracking_session_id,
        latitude, longitude, accuracy, speed, heading, recorded_at, received_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
      RETURNING *`,
      [
        tripId,
        trip.vehicle_id,
        dp.id,
        sess.id,
        payload.latitude,
        payload.longitude,
        payload.accuracy,
        payload.speed,
        payload.heading,
        payload.device_timestamp,
      ]
    );
    savedUpdate = insertRes.rows[0];

    await client.query(
      `INSERT INTO vehicle_current_locations (
        vehicle_id, trip_id, driver_id, tracking_session_id,
        latitude, longitude, accuracy, speed, heading,
        device_timestamp, received_at, tracking_status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'ACTIVE')
      ON CONFLICT (vehicle_id) DO UPDATE SET
        trip_id = EXCLUDED.trip_id,
        driver_id = EXCLUDED.driver_id,
        tracking_session_id = EXCLUDED.tracking_session_id,
        latitude = EXCLUDED.latitude,
        longitude = EXCLUDED.longitude,
        accuracy = EXCLUDED.accuracy,
        speed = EXCLUDED.speed,
        heading = EXCLUDED.heading,
        device_timestamp = EXCLUDED.device_timestamp,
        received_at = EXCLUDED.received_at,
        tracking_status = 'ACTIVE',
        updated_at = NOW()`,
      [
        trip.vehicle_id,
        tripId,
        dp.id,
        sess.id,
        payload.latitude,
        payload.longitude,
        payload.accuracy,
        payload.speed,
        payload.heading,
        payload.device_timestamp,
        savedUpdate.received_at,
      ]
    );

    await client.query(
      `UPDATE trip_tracking_sessions
       SET tracking_status = 'ACTIVE',
           last_location_at = $1,
           total_updates_count = total_updates_count + 1,
           updated_at = NOW()
       WHERE id = $2`,
      [savedUpdate.received_at, sess.id]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const tripDetail = await getTripWithRelations(tripId);
  const eta = await calculateTripEta({
    trip: tripDetail,
    session: { tracking_status: 'ACTIVE' },
    currentLocation: savedUpdate,
    stops: tripDetail.stops,
    settings,
  });

  const eventPayload = {
    trip_id: tripId,
    vehicle_id: tripDetail.vehicle_id,
    route_id: tripDetail.route_id,
    registration_number: tripDetail.registration_number,
    route_name: tripDetail.route_name,
    route_code: tripDetail.route_code,
    driver_name: tripDetail.driver_name,
    tracking_status: 'ACTIVE',
    latitude: Number(savedUpdate.latitude),
    longitude: Number(savedUpdate.longitude),
    accuracy: savedUpdate.accuracy !== null ? Number(savedUpdate.accuracy) : null,
    speed: savedUpdate.speed !== null ? Number(savedUpdate.speed) : null,
    heading: savedUpdate.heading !== null ? Number(savedUpdate.heading) : null,
    device_timestamp: savedUpdate.recorded_at,
    received_at: savedUpdate.received_at,
    poor_accuracy:
      savedUpdate.accuracy !== null && Number(savedUpdate.accuracy) > Number(settings.max_accuracy_meters),
    eta,
  };

  broadcastEvent(tripId, 'tracking:location:update', eventPayload);

  return {
    accepted: true,
    ignored: false,
    location: eventPayload,
  };
}

/**
 * Transitions active tracking sessions whose last location exceeds stale_threshold_seconds to STALE.
 * Never marks a trip COMPLETED merely because GPS updates stop.
 */
async function detectStaleSessions() {
  const settings = await getSettings();
  const threshold = Number(settings.stale_threshold_seconds || 60);

  const staleRes = await query(
    `UPDATE trip_tracking_sessions tts
     SET tracking_status = 'STALE',
         interruption_count = interruption_count + 1,
         last_interruption_reason = 'No GPS update received within stale threshold',
         stale_notified_at = NOW(),
         updated_at = NOW()
     WHERE tts.tracking_status = 'ACTIVE'
       AND COALESCE(tts.last_location_at, tts.started_at) < NOW() - ($1 || ' seconds')::INTERVAL
     RETURNING tts.id, tts.trip_id, tts.vehicle_id, tts.driver_id, tts.last_location_at`,
    [String(threshold)]
  );

  for (const row of staleRes.rows) {
    await query(
      `UPDATE vehicle_current_locations SET tracking_status = 'STALE', updated_at = NOW() WHERE trip_id = $1`,
      [row.trip_id]
    );
    broadcastEvent(row.trip_id, 'tracking:stale', {
      trip_id: row.trip_id,
      vehicle_id: row.vehicle_id,
      tracking_status: 'STALE',
      last_location_at: row.last_location_at,
    });
  }

  return staleRes.rows;
}

async function markConnectionLost(tripId, userId, reason = 'Driver socket disconnected') {
  const dp = await resolveDriverProfile(userId).catch(() => null);
  if (!dp) return null;

  const res = await query(
    `UPDATE trip_tracking_sessions
     SET tracking_status = 'CONNECTION_LOST',
         interruption_count = interruption_count + 1,
         last_interruption_reason = $1,
         updated_at = NOW()
     WHERE trip_id = $2 AND driver_id = $3 AND tracking_status = 'ACTIVE'
     RETURNING *`,
    [reason, tripId, dp.id]
  );

  if (res.rowCount) {
    await query(
      `UPDATE vehicle_current_locations SET tracking_status = 'CONNECTION_LOST', updated_at = NOW() WHERE trip_id = $1`,
      [tripId]
    );
    broadcastEvent(tripId, 'tracking:stale', {
      trip_id: tripId,
      tracking_status: 'CONNECTION_LOST',
      reason,
    });
    return res.rows[0];
  }
  return null;
}

async function checkPassengerTripAuthorization(userId, trip) {
  const res = await query(
    `SELECT pa.id, pa.passenger_code, pa.route_id, pa.schedule_id,
            pa.boarding_stop_id, pa.dropoff_stop_id, bs.stop_name AS boarding_stop_name
     FROM passenger_allocations pa
     JOIN stops bs ON bs.id = pa.boarding_stop_id
     WHERE pa.user_id = $1
       AND pa.allocation_status = 'ACTIVE'
       AND $2::date BETWEEN pa.transport_start_date AND pa.transport_end_date
       AND (
         (pa.schedule_id = $3)
         OR ($3 IS NULL AND pa.route_id = $4)
       )
     LIMIT 1`,
    [userId, trip.trip_date, trip.schedule_id, trip.route_id]
  );
  return res.rows[0] || null;
}

async function getAdminLiveTracking({ routeId, vehicleId, driverId, tripStatus, trackingStatus } = {}) {
  await detectStaleSessions();
  const settings = await getSettings();

  const values = [];
  const where = [
    `(t.trip_status IN ('IN_PROGRESS', 'DELAYED', 'SCHEDULED') AND (t.trip_date = CURRENT_DATE OR tts.tracking_status IN ('ACTIVE', 'PAUSED', 'STALE', 'CONNECTION_LOST')))`,
  ];

  if (routeId) {
    values.push(routeId);
    where.push(`t.route_id = $${values.length}`);
  }
  if (vehicleId) {
    values.push(vehicleId);
    where.push(`t.vehicle_id = $${values.length}`);
  }
  if (driverId) {
    values.push(driverId);
    where.push(`t.driver_id = $${values.length}`);
  }
  if (tripStatus) {
    values.push(String(tripStatus).toUpperCase());
    where.push(`t.trip_status = $${values.length}`);
  }
  if (trackingStatus) {
    values.push(String(trackingStatus).toUpperCase());
    where.push(`COALESCE(tts.tracking_status, 'NOT_STARTED') = $${values.length}`);
  }

  const res = await query(
    `SELECT t.id AS trip_id, t.trip_date, t.trip_status, t.scheduled_start_time, t.scheduled_end_time,
            t.actual_start_time, t.delay_minutes,
            r.id AS route_id, r.route_name, r.route_code, r.starting_point, r.destination, r.route_geometry,
            v.id AS vehicle_id, v.registration_number, v.vehicle_name, v.seating_capacity,
            dp.id AS driver_id, dp.employee_id AS driver_employee_id, u.full_name AS driver_name, u.phone AS driver_phone,
            s.schedule_name, s.schedule_code,
            COALESCE(tts.tracking_status, 'NOT_STARTED') AS tracking_status,
            tts.started_at, tts.last_location_at, tts.interruption_count, tts.total_updates_count,
            vcl.latitude, vcl.longitude, vcl.accuracy, vcl.speed, vcl.heading,
            vcl.device_timestamp, vcl.received_at
     FROM trips t
     JOIN routes r ON r.id = t.route_id
     JOIN vehicles v ON v.id = t.vehicle_id
     JOIN driver_profiles dp ON dp.id = t.driver_id
     JOIN users u ON u.id = dp.user_id
     LEFT JOIN schedules s ON s.id = t.schedule_id
     LEFT JOIN trip_tracking_sessions tts ON tts.trip_id = t.id
     LEFT JOIN vehicle_current_locations vcl ON vcl.trip_id = t.id
     WHERE ${where.join(' AND ')}
     ORDER BY CASE COALESCE(tts.tracking_status, 'NOT_STARTED')
       WHEN 'ACTIVE' THEN 0
       WHEN 'STALE' THEN 1
       WHEN 'CONNECTION_LOST' THEN 2
       WHEN 'PAUSED' THEN 3
       ELSE 4
     END, t.scheduled_start_time ASC`,
    values
  );

  return {
    items: res.rows.map((row) => ({
      ...row,
      trip_date: formatDateOnly(row.trip_date),
      latitude: row.latitude !== null ? Number(row.latitude) : null,
      longitude: row.longitude !== null ? Number(row.longitude) : null,
      accuracy: row.accuracy !== null ? Number(row.accuracy) : null,
      speed: row.speed !== null ? Number(row.speed) : null,
      heading: row.heading !== null ? Number(row.heading) : null,
    })),
    settings,
  };
}

async function getTripTrackingDetail(tripId, actor) {
  await detectStaleSessions();
  const settings = await getSettings();
  const trip = await getTripWithRelations(tripId);

  let allocation = null;
  if (actor.role === 'DRIVER') {
    const dp = await resolveDriverProfile(actor.id);
    if (trip.driver_id !== dp.id) {
      throw httpError(403, 'You can only view tracking details for trips assigned to you.');
    }
  } else if (actor.role === 'STUDENT' || actor.role === 'STAFF') {
    allocation = await checkPassengerTripAuthorization(actor.id, trip);
    if (!allocation) {
      throw httpError(403, 'You are not authorized to track this bus or route.');
    }
  }

  const curRes = await query(
    `SELECT * FROM vehicle_current_locations WHERE trip_id = $1 LIMIT 1`,
    [tripId]
  );
  const currentLoc = curRes.rows[0] || null;
  const isTrackableLive = ['ACTIVE', 'PAUSED', 'STALE', 'CONNECTION_LOST'].includes(trip.tracking_status);

  // Do not expose stale/old coordinates as live for students/staff when trip has not started or already completed
  const exposedLocation =
    actor.role === 'ADMIN' || actor.role === 'DRIVER' || isTrackableLive
      ? currentLoc
        ? {
            latitude: Number(currentLoc.latitude),
            longitude: Number(currentLoc.longitude),
            accuracy: currentLoc.accuracy !== null ? Number(currentLoc.accuracy) : null,
            speed: currentLoc.speed !== null ? Number(currentLoc.speed) : null,
            heading: currentLoc.heading !== null ? Number(currentLoc.heading) : null,
            device_timestamp: currentLoc.device_timestamp,
            received_at: currentLoc.received_at,
          }
        : null
      : null;

  const eta = await calculateTripEta({
    trip,
    session: { tracking_status: trip.tracking_status },
    currentLocation: exposedLocation,
    stops: trip.stops,
    targetStopId: allocation?.boarding_stop_id || null,
    settings,
  });

  // Hide private driver phone/employee_id from students and staff
  const safeTrip =
    actor.role === 'STUDENT' || actor.role === 'STAFF'
      ? {
          id: trip.id,
          route_id: trip.route_id,
          route_name: trip.route_name,
          route_code: trip.route_code,
          starting_point: trip.starting_point,
          destination: trip.destination,
          route_geometry: trip.route_geometry,
          schedule_id: trip.schedule_id,
          schedule_name: trip.schedule_name,
          schedule_code: trip.schedule_code,
          departure_time: trip.departure_time,
          estimated_arrival_time: trip.estimated_arrival_time,
          vehicle_registration: trip.registration_number,
          vehicle_name: trip.vehicle_name,
          driver_name: trip.driver_name,
          trip_date: trip.trip_date,
          trip_status: trip.trip_status,
          delay_minutes: trip.delay_minutes,
          tracking_status: trip.tracking_status,
          last_location_at: trip.last_location_at,
          stops: trip.stops,
          boarding_stop_id: allocation.boarding_stop_id,
          boarding_stop_name: allocation.boarding_stop_name,
        }
      : trip;

  return {
    trip: safeTrip,
    current_location: exposedLocation,
    eta,
    settings:
      actor.role === 'ADMIN' || actor.role === 'DRIVER'
        ? settings
        : { stale_threshold_seconds: settings.stale_threshold_seconds },
  };
}

async function getTripLocationHistory(tripId, actor, { limit = 500 } = {}) {
  if (actor.role !== 'ADMIN') {
    throw httpError(403, 'Only administrators can access detailed GPS tracking history.');
  }
  const trip = await getTripWithRelations(tripId);
  const res = await query(
    `SELECT id, latitude, longitude, accuracy, speed, heading, recorded_at AS device_timestamp, received_at
     FROM trip_locations
     WHERE trip_id = $1
     ORDER BY recorded_at ASC, id ASC
     LIMIT $2`,
    [tripId, limit]
  );

  return {
    trip,
    locations: res.rows.map((r) => ({
      ...r,
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      accuracy: r.accuracy !== null ? Number(r.accuracy) : null,
      speed: r.speed !== null ? Number(r.speed) : null,
      heading: r.heading !== null ? Number(r.heading) : null,
    })),
  };
}

async function getAdminTrackingHistory({ routeId, vehicleId, driverId, status, from, to, page = 1, limit = 15 } = {}) {
  const values = [];
  const where = [];
  if (routeId) {
    values.push(routeId);
    where.push(`t.route_id = $${values.length}`);
  }
  if (vehicleId) {
    values.push(vehicleId);
    where.push(`t.vehicle_id = $${values.length}`);
  }
  if (driverId) {
    values.push(driverId);
    where.push(`t.driver_id = $${values.length}`);
  }
  if (status) {
    values.push(String(status).toUpperCase());
    where.push(`COALESCE(tts.tracking_status, 'NOT_STARTED') = $${values.length}`);
  }
  if (from) {
    values.push(from);
    where.push(`t.trip_date >= $${values.length}`);
  }
  if (to) {
    values.push(to);
    where.push(`t.trip_date <= $${values.length}`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const countRes = await query(
    `SELECT COUNT(*)::INTEGER AS total
     FROM trips t
     LEFT JOIN trip_tracking_sessions tts ON tts.trip_id = t.id
     ${whereSql}`,
    values
  );

  values.push(limit);
  const limitIdx = values.length;
  values.push((page - 1) * limit);
  const offsetIdx = values.length;

  const listRes = await query(
    `SELECT t.id AS trip_id, t.trip_date, t.trip_status, t.actual_start_time, t.actual_end_time,
            r.route_name, r.route_code, v.registration_number, v.vehicle_name, u.full_name AS driver_name,
            COALESCE(tts.tracking_status, 'NOT_STARTED') AS tracking_status,
            tts.started_at, tts.stopped_at, tts.last_location_at, tts.interruption_count,
            COALESCE(tts.total_updates_count, (SELECT COUNT(*)::INTEGER FROM trip_locations tl WHERE tl.trip_id = t.id)) AS total_locations,
            (SELECT latitude FROM trip_locations tl WHERE tl.trip_id = t.id ORDER BY tl.recorded_at DESC, tl.id DESC LIMIT 1) AS last_latitude,
            (SELECT longitude FROM trip_locations tl WHERE tl.trip_id = t.id ORDER BY tl.recorded_at DESC, tl.id DESC LIMIT 1) AS last_longitude
     FROM trips t
     JOIN routes r ON r.id = t.route_id
     JOIN vehicles v ON v.id = t.vehicle_id
     JOIN driver_profiles dp ON dp.id = t.driver_id
     JOIN users u ON u.id = dp.user_id
     LEFT JOIN trip_tracking_sessions tts ON tts.trip_id = t.id
     ${whereSql}
     ORDER BY t.trip_date DESC, t.created_at DESC
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    values
  );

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

async function getMyTransportLive(userId) {
  await detectStaleSessions();
  const settings = await getSettings();

  const allocRes = await query(
    `SELECT pa.*, r.route_name, r.route_code, r.starting_point, r.destination,
            bs.stop_name AS boarding_stop_name, ds.stop_name AS dropoff_stop_name,
            s.schedule_name, s.schedule_code, s.departure_time, s.estimated_arrival_time
     FROM passenger_allocations pa
     JOIN routes r ON r.id = pa.route_id
     JOIN stops bs ON bs.id = pa.boarding_stop_id
     LEFT JOIN stops ds ON ds.id = pa.dropoff_stop_id
     JOIN schedules s ON s.id = pa.schedule_id
     WHERE pa.user_id = $1
       AND pa.allocation_status = 'ACTIVE'
       AND pa.transport_end_date >= CURRENT_DATE
     ORDER BY pa.created_at DESC
     LIMIT 1`,
    [userId]
  );

  if (!allocRes.rowCount) {
    return { allocation: null, trips: [] };
  }
  const allocation = allocRes.rows[0];

  const tripsRes = await query(
    `SELECT t.id AS trip_id, t.trip_date, t.trip_status, t.scheduled_start_time, t.scheduled_end_time,
            t.delay_minutes, v.registration_number AS vehicle_registration, v.vehicle_name,
            u.full_name AS driver_name,
            COALESCE(tts.tracking_status, 'NOT_STARTED') AS tracking_status,
            tts.last_location_at,
            vcl.latitude, vcl.longitude, vcl.speed, vcl.heading, vcl.received_at
     FROM trips t
     JOIN vehicles v ON v.id = t.vehicle_id
     JOIN driver_profiles dp ON dp.id = t.driver_id
     JOIN users u ON u.id = dp.user_id
     LEFT JOIN trip_tracking_sessions tts ON tts.trip_id = t.id
     LEFT JOIN vehicle_current_locations vcl ON vcl.trip_id = t.id
     WHERE t.schedule_id = $1
       AND t.trip_date BETWEEN $2::date AND $3::date
       AND t.trip_status IN ('IN_PROGRESS', 'DELAYED', 'SCHEDULED')
     ORDER BY CASE t.trip_status WHEN 'IN_PROGRESS' THEN 0 WHEN 'DELAYED' THEN 1 ELSE 2 END,
              t.trip_date ASC, t.scheduled_start_time ASC
     LIMIT 5`,
    [
      allocation.schedule_id,
      formatDateOnly(allocation.transport_start_date),
      formatDateOnly(allocation.transport_end_date),
    ]
  );

  const stopsRes = await query(
    `SELECT rs.stop_id, rs.stop_sequence, st.stop_name, st.latitude, st.longitude
     FROM route_stops rs JOIN stops st ON st.id = rs.stop_id
     WHERE rs.route_id = $1 AND rs.is_active = TRUE
     ORDER BY rs.stop_sequence ASC`,
    [allocation.route_id]
  );

  const trips = [];
  for (const t of tripsRes.rows) {
    const isLive = ['ACTIVE', 'PAUSED', 'STALE', 'CONNECTION_LOST'].includes(t.tracking_status);
    const loc =
      isLive && t.latitude !== null
        ? {
            latitude: Number(t.latitude),
            longitude: Number(t.longitude),
            speed: t.speed !== null ? Number(t.speed) : null,
            heading: t.heading !== null ? Number(t.heading) : null,
            received_at: t.received_at,
          }
        : null;
    const eta = await calculateTripEta({
      trip: { id: t.trip_id, ...allocation },
      session: { tracking_status: t.tracking_status },
      currentLocation: loc,
      stops: stopsRes.rows,
      targetStopId: allocation.boarding_stop_id,
      settings,
    });

    trips.push({
      trip_id: t.trip_id,
      trip_date: formatDateOnly(t.trip_date),
      trip_status: t.trip_status,
      scheduled_start_time: t.scheduled_start_time,
      delay_minutes: t.delay_minutes,
      vehicle_registration: t.vehicle_registration,
      vehicle_name: t.vehicle_name,
      driver_name: t.driver_name,
      tracking_status: t.tracking_status,
      last_location_at: t.last_location_at,
      current_location: loc,
      eta,
    });
  }

  return {
    allocation: {
      ...allocation,
      transport_start_date: formatDateOnly(allocation.transport_start_date),
      transport_end_date: formatDateOnly(allocation.transport_end_date),
      stops: stopsRes.rows,
    },
    trips,
  };
}

/**
 * Safely deletes GPS coordinates older than retention_days ONLY for COMPLETED or CANCELLED trips.
 */
async function cleanupExpiredLocationHistory(adminId = null) {
  const settings = await getSettings();
  const retentionDays = Number(settings.retention_days || 30);

  const res = await query(
    `DELETE FROM trip_locations tl
     USING trips t
     WHERE tl.trip_id = t.id
       AND t.trip_status IN ('COMPLETED', 'CANCELLED')
       AND tl.received_at < NOW() - ($1 || ' days')::INTERVAL`,
    [String(retentionDays)]
  );

  if (adminId) {
    await query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_values)
       VALUES ($1, 'CLEANUP_LOCATION_HISTORY', 'TRIP_LOCATIONS', 'RETENTION', $2::jsonb)`,
      [adminId, JSON.stringify({ retention_days: retentionDays, deleted_rows: res.rowCount })]
    );
  }

  return { retention_days: retentionDays, deleted_rows: res.rowCount };
}

async function getTrackingDashboardSummary(actor) {
  await detectStaleSessions();

  if (actor.role === 'ADMIN') {
    const res = await query(`
      SELECT
        (SELECT COUNT(*)::INTEGER FROM trip_tracking_sessions WHERE tracking_status = 'ACTIVE') AS active_tracked_buses,
        (SELECT COUNT(*)::INTEGER FROM trips WHERE trip_status IN ('IN_PROGRESS', 'DELAYED')) AS active_trips,
        (SELECT COUNT(*)::INTEGER FROM trip_tracking_sessions WHERE tracking_status = 'STALE') AS stale_sessions,
        (SELECT COUNT(*)::INTEGER FROM trip_tracking_sessions WHERE tracking_status = 'CONNECTION_LOST') AS lost_connection_sessions,
        (SELECT COALESCE(SUM(interruption_count), 0)::INTEGER FROM trip_tracking_sessions WHERE updated_at >= CURRENT_DATE) AS interruptions_today,
        (SELECT COUNT(*)::INTEGER FROM trips t LEFT JOIN trip_tracking_sessions tts ON tts.trip_id = t.id
          WHERE t.trip_status = 'IN_PROGRESS' AND (tts.last_location_at IS NULL OR tts.tracking_status IN ('STALE', 'CONNECTION_LOST', 'NOT_STARTED'))) AS vehicles_without_recent_updates
    `);
    return res.rows[0];
  }

  if (actor.role === 'DRIVER') {
    const trips = await getDriverAssignedTrips(actor.id);
    const activeTrip = trips.find((t) => t.trip_status === 'IN_PROGRESS') || trips[0] || null;
    let nextStop = null;
    if (activeTrip) {
      const stopRes = await query(
        `SELECT st.stop_name, rs.stop_sequence FROM route_stops rs JOIN stops st ON st.id = rs.stop_id
         WHERE rs.route_id = $1 ORDER BY rs.stop_sequence ASC LIMIT 1`,
        [activeTrip.route_id]
      );
      nextStop = stopRes.rows[0]?.stop_name || null;
    }
    return {
      current_trip: activeTrip,
      tracking_status: activeTrip?.tracking_status || 'NOT_STARTED',
      next_stop: nextStop,
    };
  }

  if (actor.role === 'STUDENT' || actor.role === 'STAFF') {
    const live = await getMyTransportLive(actor.id);
    const primaryTrip = live.trips?.[0] || null;
    return {
      has_allocation: Boolean(live.allocation),
      upcoming_trip: primaryTrip,
    };
  }

  return {};
}

module.exports = {
  registerTrackingBroadcaster,
  getSettings,
  updateSettings,
  getDriverAssignedTrips,
  startTracking,
  pauseTracking,
  resumeTracking,
  stopTracking,
  recordLocationUpdate,
  detectStaleSessions,
  markConnectionLost,
  checkPassengerTripAuthorization,
  getAdminLiveTracking,
  getTripTrackingDetail,
  getTripLocationHistory,
  getAdminTrackingHistory,
  getMyTransportLive,
  cleanupExpiredLocationHistory,
  getTrackingDashboardSummary,
};
