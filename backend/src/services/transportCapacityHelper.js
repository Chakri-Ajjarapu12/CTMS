const {
  generatePassVerificationToken,
  hashPassToken,
  encryptPassToken,
} = require('../utils/passTokenUtils');

function httpError(statusCode, message, errors = []) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.errors = errors;
  return err;
}

function formatDateOnly(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

/**
 * Validates that the selected route is ACTIVE, the schedule is PUBLISHED/ACTIVE on that route,
 * the stops belong to the route with appropriate pickup/dropoff flags, and the dates fit the schedule.
 */
async function validateRouteStopAndSchedule(
  client,
  { routeId, boardingStopId, dropoffStopId, scheduleId, startDate, endDate }
) {
  const routeRes = await client.query(
    `SELECT id, route_name, route_code, status, is_active FROM routes WHERE id = $1 LIMIT 1`,
    [routeId]
  );
  if (!routeRes.rowCount) {
    throw httpError(400, 'Selected route does not exist.');
  }
  const route = routeRes.rows[0];
  if (route.status !== 'ACTIVE' || !route.is_active) {
    throw httpError(409, `Route ${route.route_code} is not currently active.`);
  }

  const scheduleRes = await client.query(
    `SELECT s.*, v.registration_number, v.vehicle_name, v.seating_capacity, v.status AS vehicle_status
     FROM schedules s
     JOIN vehicles v ON v.id = s.vehicle_id
     WHERE s.id = $1 LIMIT 1`,
    [scheduleId]
  );
  if (!scheduleRes.rowCount) {
    throw httpError(400, 'Selected schedule does not exist.');
  }
  const schedule = scheduleRes.rows[0];
  if (schedule.route_id !== routeId) {
    throw httpError(400, 'Selected schedule does not belong to the selected route.');
  }
  if (!['PUBLISHED', 'ACTIVE'].includes(schedule.status) || !schedule.is_active) {
    throw httpError(409, `Schedule ${schedule.schedule_code} is not open for registration.`);
  }
  if (!['AVAILABLE', 'ON_TRIP'].includes(schedule.vehicle_status)) {
    throw httpError(409, `Assigned vehicle ${schedule.registration_number} is currently unavailable.`);
  }

  const schedFrom = formatDateOnly(schedule.effective_from);
  const schedUntil = formatDateOnly(schedule.effective_until);
  if (startDate && schedFrom && startDate < schedFrom) {
    throw httpError(400, `Transport start date cannot be before schedule effective date (${schedFrom}).`);
  }
  if (endDate && schedUntil && endDate > schedUntil) {
    throw httpError(400, `Transport end date cannot exceed schedule validity (${schedUntil}).`);
  }

  const boardingRes = await client.query(
    `SELECT rs.stop_id, rs.pickup_enabled, rs.is_active, s.stop_name
     FROM route_stops rs
     JOIN stops s ON s.id = rs.stop_id
     WHERE rs.route_id = $1 AND rs.stop_id = $2
     LIMIT 1`,
    [routeId, boardingStopId]
  );
  if (!boardingRes.rowCount || !boardingRes.rows[0].is_active || !boardingRes.rows[0].pickup_enabled) {
    throw httpError(400, 'Selected boarding stop is not enabled for pickup on this route.');
  }

  if (dropoffStopId) {
    const dropoffRes = await client.query(
      `SELECT rs.stop_id, rs.dropoff_enabled, rs.is_active, s.stop_name
       FROM route_stops rs
       JOIN stops s ON s.id = rs.stop_id
       WHERE rs.route_id = $1 AND rs.stop_id = $2
       LIMIT 1`,
      [routeId, dropoffStopId]
    );
    if (!dropoffRes.rowCount || !dropoffRes.rows[0].is_active || !dropoffRes.rows[0].dropoff_enabled) {
      throw httpError(400, 'Selected drop-off stop is not enabled for drop-off on this route.');
    }
  }

  return { route, schedule };
}

/**
 * Locks the target schedule & vehicle rows inside an active transaction, counts overlapping
 * ACTIVE passenger allocations (excluding Cancelled/Expired/Replaced/Suspended), and verifies seat availability.
 */
async function lockScheduleAndCheckCapacity(
  client,
  { scheduleId, startDate, endDate, excludeAllocationId = null }
) {
  const schedRes = await client.query(
    `SELECT s.id, s.schedule_name, s.schedule_code, s.route_id, s.vehicle_id, s.passenger_limit,
            s.status, s.is_active, s.effective_from, s.effective_until,
            v.seating_capacity, v.status AS vehicle_status, v.registration_number, v.vehicle_name
     FROM schedules s
     JOIN vehicles v ON v.id = s.vehicle_id
     WHERE s.id = $1
     FOR UPDATE OF s, v`,
    [scheduleId]
  );

  if (!schedRes.rowCount) {
    throw httpError(404, 'Schedule not found.');
  }

  const row = schedRes.rows[0];
  if (!['PUBLISHED', 'ACTIVE'].includes(row.status) || !row.is_active) {
    throw httpError(409, 'Schedule is no longer active or published.');
  }
  if (!['AVAILABLE', 'ON_TRIP'].includes(row.vehicle_status)) {
    throw httpError(409, `Vehicle ${row.registration_number} is not available for passenger allocation.`);
  }

  const permittedCapacity = row.passenger_limit
    ? Math.min(Number(row.passenger_limit), Number(row.seating_capacity))
    : Number(row.seating_capacity);

  const params = [scheduleId, startDate, endDate];
  let excludeSql = '';
  if (excludeAllocationId) {
    params.push(excludeAllocationId);
    excludeSql = `AND id <> $${params.length}`;
  }

  const activeAllocRes = await client.query(
    `SELECT id, seat_number
     FROM passenger_allocations
     WHERE schedule_id = $1
       AND allocation_status = 'ACTIVE'
       AND transport_start_date <= $3
       AND transport_end_date >= $2
       ${excludeSql}
     ORDER BY seat_number ASC NULLS LAST`,
    params
  );

  const activeCount = activeAllocRes.rowCount;
  if (activeCount >= permittedCapacity) {
    throw httpError(
      409,
      `Vehicle capacity (${permittedCapacity} seats) has been reached for schedule ${row.schedule_code} during the requested period. Place the application on the waitlist instead.`,
      [{ field: 'capacity', message: 'Vehicle passenger capacity reached.' }]
    );
  }

  const usedSeats = new Set(
    activeAllocRes.rows.map((r) => r.seat_number).filter((n) => Number.isInteger(n) && n > 0)
  );
  let nextSeatNumber = 1;
  while (usedSeats.has(nextSeatNumber)) {
    nextSeatNumber += 1;
  }

  return {
    schedule: row,
    permittedCapacity,
    activeCount,
    availableSeats: permittedCapacity - activeCount,
    nextSeatNumber,
  };
}

/**
 * Generates a unique pass number and cryptographically random verification token,
 * storing the SHA-256 hash for lookups and AES-256-GCM ciphertext for holder display.
 */
async function issuePassForAllocation(
  client,
  { allocationId, userId, validFrom, validUntil, issuedBy }
) {
  const seqRes = await client.query(`SELECT nextval('seq_transport_pass_number') AS seq`);
  const year = new Date().getUTCFullYear();
  const passNumber = `AITAM-TP-${year}-${String(seqRes.rows[0].seq).padStart(5, '0')}`;

  const rawToken = generatePassVerificationToken();
  const tokenHash = hashPassToken(rawToken);
  const tokenEncrypted = encryptPassToken(rawToken);

  const passRes = await client.query(
    `INSERT INTO transport_passes (
      pass_number, passenger_allocation_id, user_id,
      verification_token_hash, verification_token_encrypted,
      valid_from, valid_until, status, issued_by
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'ACTIVE', $8)
    RETURNING *`,
    [passNumber, allocationId, userId, tokenHash, tokenEncrypted, validFrom, validUntil, issuedBy]
  );

  return { pass: passRes.rows[0], rawToken };
}

module.exports = {
  httpError,
  formatDateOnly,
  validateRouteStopAndSchedule,
  lockScheduleAndCheckCapacity,
  issuePassForAllocation,
};
