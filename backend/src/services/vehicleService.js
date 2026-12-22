const { pool, query } = require('../config/database');

function notFound(message = 'Vehicle not found.') {
  const error = new Error(message);
  error.statusCode = 404;
  return error;
}

function conflict(message, errors = []) {
  const error = new Error(message);
  error.statusCode = 409;
  error.errors = errors;
  return error;
}

const ASSIGNMENT_SELECT = `
  COALESCE(
    (SELECT jsonb_build_object(
      'id', u.id, 'full_name', u.full_name, 'email', u.email,
      'source', 'TRIP', 'trip_id', t.id, 'route_name', r.route_name
    )
     FROM trips t
     JOIN routes r ON r.id = t.route_id
     JOIN driver_profiles dp ON dp.id = t.driver_id
     JOIN users u ON u.id = dp.user_id
     WHERE t.vehicle_id = v.id
       AND t.trip_status IN ('IN_PROGRESS', 'DELAYED', 'SCHEDULED')
       AND t.trip_date = CURRENT_DATE
     ORDER BY CASE t.trip_status WHEN 'IN_PROGRESS' THEN 1 WHEN 'DELAYED' THEN 2 ELSE 3 END
     LIMIT 1),
    (SELECT jsonb_build_object(
      'id', u.id, 'full_name', u.full_name, 'email', u.email,
      'source', 'ALLOCATION', 'allocation_id', va.id
    )
     FROM vehicle_allocations va
     JOIN driver_profiles dp ON dp.id = va.driver_id
     JOIN users u ON u.id = dp.user_id
     WHERE va.vehicle_id = v.id
       AND va.allocation_status IN ('RESERVED', 'CONFIRMED')
       AND va.booking_start <= NOW() AND va.booking_end >= NOW()
     ORDER BY va.booking_start DESC LIMIT 1),
    (SELECT jsonb_build_object(
      'id', u.id, 'full_name', u.full_name, 'email', u.email,
      'source', 'SCHEDULE', 'schedule_id', s.id, 'route_name', r.route_name
    )
     FROM schedules s
     JOIN routes r ON r.id = s.route_id
     JOIN driver_profiles dp ON dp.id = s.driver_id
     JOIN users u ON u.id = dp.user_id
     WHERE s.vehicle_id = v.id
       AND s.is_active = TRUE
       AND s.effective_from <= CURRENT_DATE
       AND (s.effective_until IS NULL OR s.effective_until >= CURRENT_DATE)
       AND CASE EXTRACT(ISODOW FROM CURRENT_DATE)
         WHEN 1 THEN 'MON' WHEN 2 THEN 'TUE' WHEN 3 THEN 'WED'
         WHEN 4 THEN 'THU' WHEN 5 THEN 'FRI' WHEN 6 THEN 'SAT' ELSE 'SUN'
       END = ANY(s.operating_days)
     ORDER BY s.departure_time ASC
     LIMIT 1)
  ) AS current_assignment
`;

async function findVehicle(id) {
  const result = await query(
    `SELECT v.*, ${ASSIGNMENT_SELECT.replace(/v\./g, 'v.')}
     FROM vehicles v WHERE v.id = $1 LIMIT 1`,
    [id]
  );
  if (!result.rows[0]) throw notFound();
  return result.rows[0];
}

async function createVehicle(body) {
  const duplicate = await query(
    'SELECT id FROM vehicles WHERE LOWER(registration_number) = LOWER($1) LIMIT 1',
    [body.registration_number.trim()]
  );
  if (duplicate.rowCount) throw conflict('A vehicle with this registration number already exists.');

  const result = await query(
    `INSERT INTO vehicles (
      registration_number, vehicle_name, vehicle_type, seating_capacity, model,
      manufacturer, fuel_type, status, insurance_expiry_date, last_service_date,
      next_service_date, description
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
    RETURNING *`,
    [
      body.registration_number.trim(),
      body.vehicle_name.trim(),
      body.vehicle_type,
      Number(body.seating_capacity),
      body.model?.trim() || null,
      body.manufacturer?.trim() || null,
      body.fuel_type || null,
      body.status || 'AVAILABLE',
      body.insurance_expiry_date || null,
      body.last_service_date || null,
      body.next_service_date || null,
      body.description?.trim() || null,
    ]
  );
  return result.rows[0];
}

async function listVehicles({ search, vehicleType, status, page = 1, limit = 10, sort = 'created_at', order = 'desc' }) {
  const values = [];
  const where = [];
  if (search) {
    values.push(`%${search.trim()}%`);
    where.push(`(v.registration_number ILIKE $${values.length} OR v.vehicle_name ILIKE $${values.length})`);
  }
  if (vehicleType) {
    values.push(vehicleType);
    where.push(`v.vehicle_type = $${values.length}`);
  }
  if (status) {
    values.push(status);
    where.push(`v.status = $${values.length}`);
  }
  const sortColumns = {
    created_at: 'v.created_at',
    registration_number: 'v.registration_number',
    vehicle_name: 'v.vehicle_name',
    seating_capacity: 'v.seating_capacity',
  };
  const sortSql = sortColumns[sort] || sortColumns.created_at;
  const sortDirection = String(order).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  values.push(limit);
  const limitIndex = values.length;
  values.push((page - 1) * limit);
  const offsetIndex = values.length;
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const countResult = await query(`SELECT COUNT(*)::INTEGER AS total FROM vehicles v ${whereSql}`, values.slice(0, -2));
  const listResult = await query(
    `SELECT v.*, ${ASSIGNMENT_SELECT}
     FROM vehicles v ${whereSql}
     ORDER BY ${sortSql} ${sortDirection}
     LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
    values
  );
  return {
    items: listResult.rows,
    pagination: { page, limit, total: countResult.rows[0].total, total_pages: Math.ceil(countResult.rows[0].total / limit) },
  };
}

async function getVehicle(id) {
  const vehicle = await findVehicle(id);
  const maintenance = await query(
    `SELECT vm.*, u.full_name AS created_by_name
     FROM vehicle_maintenance vm
     LEFT JOIN users u ON u.id = vm.created_by
     WHERE vm.vehicle_id = $1
     ORDER BY vm.service_date DESC, vm.created_at DESC`,
    [id]
  );
  return { ...vehicle, maintenance_history: maintenance.rows };
}

async function updateVehicle(id, body) {
  await findVehicle(id);
  if (body.registration_number) {
    const duplicate = await query(
      'SELECT id FROM vehicles WHERE LOWER(registration_number) = LOWER($1) AND id <> $2 LIMIT 1',
      [body.registration_number.trim(), id]
    );
    if (duplicate.rowCount) throw conflict('A vehicle with this registration number already exists.');
  }
  const fields = [
    ['registration_number', body.registration_number?.trim()],
    ['vehicle_name', body.vehicle_name?.trim()],
    ['vehicle_type', body.vehicle_type],
    ['seating_capacity', body.seating_capacity !== undefined ? Number(body.seating_capacity) : undefined],
    ['model', body.model?.trim() || null],
    ['manufacturer', body.manufacturer?.trim() || null],
    ['fuel_type', body.fuel_type || null],
    ['insurance_expiry_date', body.insurance_expiry_date || null],
    ['last_service_date', body.last_service_date || null],
    ['next_service_date', body.next_service_date || null],
    ['description', body.description?.trim() || null],
  ];
  const present = fields.filter(([, value]) => value !== undefined);
  if (!present.length) return findVehicle(id);
  const setSql = present.map(([,], index) => `${present[index][0]} = $${index + 1}`).join(', ');
  const values = present.map(([, value]) => value);
  values.push(id);
  const result = await query(
    `UPDATE vehicles SET ${setSql}, updated_at = NOW() WHERE id = $${values.length} RETURNING *`,
    values
  );
  return findVehicle(result.rows[0].id);
}

async function getActiveOperationalConflict(client, vehicleId) {
  const trip = await client.query(
    `SELECT id, trip_status FROM trips
     WHERE vehicle_id = $1 AND trip_status IN ('IN_PROGRESS','DELAYED','SCHEDULED') AND trip_date = CURRENT_DATE
     ORDER BY CASE trip_status WHEN 'IN_PROGRESS' THEN 1 WHEN 'DELAYED' THEN 2 ELSE 3 END LIMIT 1`,
    [vehicleId]
  );
  if (trip.rowCount) return { type: 'trip', id: trip.rows[0].id };
  const allocation = await client.query(
    `SELECT id FROM vehicle_allocations
     WHERE vehicle_id = $1 AND allocation_status IN ('RESERVED','CONFIRMED')
       AND booking_start <= NOW() AND booking_end >= NOW() LIMIT 1`,
    [vehicleId]
  );
  if (allocation.rowCount) return { type: 'allocation', id: allocation.rows[0].id };
  return null;
}

async function changeStatus(id, status) {
  const vehicle = await findVehicle(id);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const active = await getActiveOperationalConflict(client, id);
    if (status === 'INACTIVE' && active) throw conflict('This vehicle cannot be deactivated while it has an active trip or allocation.');
    if (status === 'AVAILABLE' && active) throw conflict('This vehicle cannot be marked AVAILABLE while it has an active trip or allocation.');
    if (status === 'MAINTENANCE') {
      const ongoing = await client.query(
        `SELECT id FROM trips WHERE vehicle_id=$1 AND trip_status='IN_PROGRESS' AND trip_date=CURRENT_DATE LIMIT 1`,
        [id]
      );
      if (ongoing.rowCount) throw conflict('This vehicle cannot enter MAINTENANCE while an ongoing trip is assigned.');
    }
    if (status === 'ON_TRIP' && !active) throw conflict('ON_TRIP can only be set while the vehicle has an active trip or allocation.');
    const result = await client.query(
      'UPDATE vehicles SET status=$1, updated_at=NOW() WHERE id=$2 RETURNING *',
      [status, id]
    );
    await client.query('COMMIT');
    return { ...vehicle, ...result.rows[0] };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function deactivateVehicle(id) {
  return changeStatus(id, 'INACTIVE');
}

async function getStats() {
  const result = await query(`
    SELECT
      COUNT(*)::INTEGER AS total,
      COUNT(*) FILTER (WHERE status='AVAILABLE')::INTEGER AS available,
      COUNT(*) FILTER (WHERE status='ON_TRIP')::INTEGER AS on_trip,
      COUNT(*) FILTER (WHERE status='MAINTENANCE')::INTEGER AS maintenance,
      COUNT(*) FILTER (WHERE status='INACTIVE')::INTEGER AS inactive
    FROM vehicles
  `);
  return result.rows[0];
}

async function getAlerts(warningDays = 30) {
  const result = await query(
    `WITH flags AS (
      SELECT v.*,
        CASE
          WHEN v.insurance_expiry_date IS NOT NULL AND v.insurance_expiry_date < CURRENT_DATE THEN 'EXPIRED'
          WHEN v.insurance_expiry_date IS NOT NULL AND v.insurance_expiry_date <= CURRENT_DATE + ($1 || ' days')::INTERVAL THEN 'DUE_SOON'
          ELSE 'VALID'
        END AS insurance_alert,
        CASE
          WHEN v.next_service_date IS NOT NULL AND v.next_service_date < CURRENT_DATE THEN 'OVERDUE'
          WHEN v.next_service_date IS NOT NULL AND v.next_service_date <= CURRENT_DATE + ($1 || ' days')::INTERVAL THEN 'DUE_SOON'
          ELSE 'VALID'
        END AS service_alert
      FROM vehicles v
      WHERE v.status <> 'INACTIVE'
    )
    SELECT
      COALESCE(jsonb_agg(jsonb_build_object('id',id,'registration_number',registration_number,'vehicle_name',vehicle_name,'alert','INSURANCE_EXPIRED','expiry_date',insurance_expiry_date)) FILTER (WHERE insurance_alert='EXPIRED'), '[]') AS insurance_expired,
      COALESCE(jsonb_agg(jsonb_build_object('id',id,'registration_number',registration_number,'vehicle_name',vehicle_name,'alert','INSURANCE_DUE_SOON','expiry_date',insurance_expiry_date)) FILTER (WHERE insurance_alert='DUE_SOON'), '[]') AS insurance_due_soon,
      COALESCE(jsonb_agg(jsonb_build_object('id',id,'registration_number',registration_number,'vehicle_name',vehicle_name,'alert','SERVICE_OVERDUE','next_service_date',next_service_date)) FILTER (WHERE service_alert='OVERDUE'), '[]') AS service_overdue,
      COALESCE(jsonb_agg(jsonb_build_object('id',id,'registration_number',registration_number,'vehicle_name',vehicle_name,'alert','SERVICE_DUE_SOON','next_service_date',next_service_date)) FILTER (WHERE service_alert='DUE_SOON'), '[]') AS service_due_soon
    FROM flags`,
    [String(warningDays)]
  );
  return result.rows[0];
}

async function createMaintenance(vehicleId, body, userId) {
  await findVehicle(vehicleId);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `INSERT INTO vehicle_maintenance (
        vehicle_id, maintenance_type, description, service_date, next_service_date,
        cost, service_provider, remarks, created_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [vehicleId, body.maintenance_type, body.description?.trim() || null, body.service_date,
       body.next_service_date || null, Number(body.cost || 0), body.service_provider?.trim() || null,
       body.remarks?.trim() || null, userId]
    );
    await client.query(
      `UPDATE vehicles SET
        last_service_date=(SELECT MAX(service_date) FROM vehicle_maintenance WHERE vehicle_id=$1),
        next_service_date=(SELECT next_service_date FROM vehicle_maintenance
          WHERE vehicle_id=$1 AND next_service_date IS NOT NULL
          ORDER BY service_date DESC, created_at DESC LIMIT 1),
        updated_at=NOW()
       WHERE id=$1`,
      [vehicleId]
    );
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function listMaintenance(vehicleId) {
  await findVehicle(vehicleId);
  const result = await query(
    `SELECT vm.*, u.full_name AS created_by_name
     FROM vehicle_maintenance vm LEFT JOIN users u ON u.id=vm.created_by
     WHERE vm.vehicle_id=$1
     ORDER BY vm.service_date DESC, vm.created_at DESC`,
    [vehicleId]
  );
  return result.rows;
}

async function updateMaintenance(vehicleId, recordId, body) {
  await findVehicle(vehicleId);
  const fields = [
    ['maintenance_type', body.maintenance_type],
    ['description', body.description?.trim() || null],
    ['service_date', body.service_date],
    ['next_service_date', body.next_service_date || null],
    ['cost', body.cost !== undefined ? Number(body.cost) : undefined],
    ['service_provider', body.service_provider?.trim() || null],
    ['remarks', body.remarks?.trim() || null],
  ];
  const present = fields.filter(([, value]) => value !== undefined);
  if (!present.length) throw new Error('No maintenance changes supplied.');
  const setSql = present.map(([,], i) => `${present[i][0]}=$${i + 1}`).join(', ');
  const values = present.map(([, value]) => value);
  values.push(vehicleId, recordId);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `UPDATE vehicle_maintenance SET ${setSql}, updated_at=NOW()
       WHERE vehicle_id=$${values.length - 1} AND id=$${values.length} RETURNING *`,
      values
    );
    if (!result.rowCount) throw notFound('Maintenance record not found.');
    await client.query(
      `UPDATE vehicles SET
        last_service_date=(SELECT MAX(service_date) FROM vehicle_maintenance WHERE vehicle_id=$1),
        next_service_date=(SELECT next_service_date FROM vehicle_maintenance
          WHERE vehicle_id=$1 AND next_service_date IS NOT NULL
          ORDER BY service_date DESC, created_at DESC LIMIT 1),
        updated_at=NOW() WHERE id=$1`,
      [vehicleId]
    );
    await client.query('COMMIT');
    return result.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  createVehicle,
  listVehicles,
  getVehicle,
  updateVehicle,
  changeStatus,
  deactivateVehicle,
  getStats,
  getAlerts,
  createMaintenance,
  listMaintenance,
  updateMaintenance,
};
