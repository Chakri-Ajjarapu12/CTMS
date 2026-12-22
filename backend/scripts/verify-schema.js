const { pool, testDatabaseConnection, closeDatabasePool } = require('../src/config/database');
const { getHealthStatus } = require('../src/services/healthService');

const EXPECTED_TABLES = [
  'roles',
  'users',
  'student_profiles',
  'staff_profiles',
  'driver_profiles',
  'vehicles',
  'routes',
  'stops',
  'route_stops',
  'schedules',
  'trips',
  'trip_locations',
  'vehicle_requests',
  'vehicle_allocations',
  'notifications',
  'device_tokens',
  'audit_logs',
];

const EXPECTED_ROLES = ['ADMIN', 'STUDENT', 'DRIVER', 'STAFF'];

const EXPECTED_MIGRATIONS = [
  '001_extensions_roles_and_users',
  '002_user_profiles',
  '003_vehicles',
  '004_routes_and_stops',
  '005_schedules_and_trips',
  '006_trip_locations',
  '007_vehicle_booking',
  '008_notifications_and_device_tokens',
  '009_audit_logs_and_indexes',
];

const results = [];

function record(testId, label, passed, detail = '') {
  results.push({ testId, label, passed, detail });
  const badge = passed ? 'PASS' : 'FAIL';
  console.log(`[${badge}] ${testId}: ${label}${detail ? ` — ${detail}` : ''}`);
}

async function expectPgError(client, savepointName, expectedCode, queryFn) {
  await client.query(`SAVEPOINT ${savepointName}`);
  try {
    await queryFn();
    await client.query(`ROLLBACK TO SAVEPOINT ${savepointName}`);
    await client.query(`RELEASE SAVEPOINT ${savepointName}`);
    return { ok: false, reason: `Expected PostgreSQL error ${expectedCode}, but query succeeded.` };
  } catch (error) {
    await client.query(`ROLLBACK TO SAVEPOINT ${savepointName}`);
    await client.query(`RELEASE SAVEPOINT ${savepointName}`);
    if (error.code === expectedCode) {
      return { ok: true, reason: `Rejected with PG code ${error.code}` };
    }
    return {
      ok: false,
      reason: `Expected PG code ${expectedCode}, got ${error.code || 'UNKNOWN'} (${error.message})`,
    };
  }
}

async function runVerification() {
  let client;

  try {
    // TEST 1: Connection to ctms_db
    const conn = await testDatabaseConnection();
    record(
      'TEST 1',
      'Database connectivity',
      conn.connected,
      conn.connected ? `Connected to ${conn.databaseName}` : conn.errorMessage
    );

    if (!conn.connected) {
      throw new Error('Cannot proceed with schema verification without database connectivity.');
    }

    // TEST 2: All 17 tables exist
    const tablesRes = await pool.query(
      `
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      `
    );
    const existingTables = new Set(tablesRes.rows.map((r) => r.table_name));
    const missingTables = EXPECTED_TABLES.filter((t) => !existingTables.has(t));
    record(
      'TEST 2',
      'All 17 CTMS tables exist',
      missingTables.length === 0,
      missingTables.length === 0
        ? `Verified ${EXPECTED_TABLES.length} tables`
        : `Missing: ${missingTables.join(', ')}`
    );

    // TEST 3: Initial 4 roles exist
    const rolesRes = await pool.query('SELECT id, role_name FROM roles');
    const roleMap = new Map(rolesRes.rows.map((r) => [r.role_name, r.id]));
    const missingRoles = EXPECTED_ROLES.filter((role) => !roleMap.has(role));
    record(
      'TEST 3',
      'Initial 4 roles seeded',
      missingRoles.length === 0,
      missingRoles.length === 0
        ? `Found: ${EXPECTED_ROLES.join(', ')}`
        : `Missing: ${missingRoles.join(', ')}`
    );

    // Isolated transaction for Tests 4–10 (rolled back completely at the end).
    client = await pool.connect();
    await client.query('BEGIN');

    try {
      const adminRoleId = roleMap.get('ADMIN');
      const driverRoleId = roleMap.get('DRIVER');
      const staffRoleId = roleMap.get('STAFF');
      const fakeHash = '$2b$10$verify_only_not_a_real_password_hash';

      // Create temporary fixtures strictly inside this rolled-back transaction.
      const adminUser = (
        await client.query(
          `INSERT INTO users (role_id, full_name, email, phone, password_hash)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [adminRoleId, 'Verify Admin', 'verify-admin@ctms.local', '9000000001', fakeHash]
        )
      ).rows[0];

      const staffUser = (
        await client.query(
          `INSERT INTO users (role_id, full_name, email, phone, password_hash)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [staffRoleId, 'Verify Staff', 'verify-staff@ctms.local', '9000000002', fakeHash]
        )
      ).rows[0];

      const driverUser = (
        await client.query(
          `INSERT INTO users (role_id, full_name, email, phone, password_hash)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [driverRoleId, 'Verify Driver', 'verify-driver@ctms.local', '9000000003', fakeHash]
        )
      ).rows[0];

      const driverProfile = (
        await client.query(
          `INSERT INTO driver_profiles (user_id, license_number, license_expiry_date, experience_years)
           VALUES ($1, $2, $3, $4) RETURNING id`,
          [driverUser.id, 'VERIFY-LIC-001', '2030-12-31', 5]
        )
      ).rows[0];

      const vehicle = (
        await client.query(
          `INSERT INTO vehicles (registration_number, vehicle_name, vehicle_type, seating_capacity, status)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          ['AP39-VERIFY-01', 'Verify Bus 1', 'BUS', 45, 'AVAILABLE']
        )
      ).rows[0];

      const secondVehicle = (
        await client.query(
          `INSERT INTO vehicles (registration_number, vehicle_name, vehicle_type, seating_capacity, status)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          ['AP39-VERIFY-02', 'Verify Van 1', 'VAN', 12, 'AVAILABLE']
        )
      ).rows[0];

      const route = (
        await client.query(
          `INSERT INTO routes (route_name, route_code, starting_point, destination, distance_km, estimated_duration_minutes)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          ['Verify Route', 'VERIFY-R01', 'Town Gate', 'AITAM Campus', 18.5, 35]
        )
      ).rows[0];

      const stopA = (
        await client.query(
          `INSERT INTO stops (stop_name, latitude, longitude)
           VALUES ($1, $2, $3) RETURNING id`,
          ['Verify Stop A', 18.6095, 84.2345]
        )
      ).rows[0];

      const stopB = (
        await client.query(
          `INSERT INTO stops (stop_name, latitude, longitude)
           VALUES ($1, $2, $3) RETURNING id`,
          ['Verify Stop B', 18.5672, 84.1951]
        )
      ).rows[0];

      await client.query(
        `INSERT INTO route_stops (route_id, stop_id, stop_sequence, distance_from_start_km, estimated_arrival_offset_minutes)
         VALUES ($1, $2, 1, 0, 0)`,
        [route.id, stopA.id]
      );

      // TEST 4: Foreign key enforcement
      const fkCheck = await expectPgError(client, 'sp_fk', '23503', () =>
        client.query(
          `INSERT INTO users (role_id, full_name, email, password_hash)
           VALUES ($1, 'Invalid Role User', 'bad-role@ctms.local', $2)`,
          [9999, fakeHash]
        )
      );
      record('TEST 4', 'Foreign key constraints reject invalid references', fkCheck.ok, fkCheck.reason);

      // TEST 5: Unique constraints on email & registration_number
      const uqEmailCheck = await expectPgError(client, 'sp_uq_email', '23505', () =>
        client.query(
          `INSERT INTO users (role_id, full_name, email, password_hash)
           VALUES ($1, 'Duplicate Email', 'VERIFY-ADMIN@CTMS.LOCAL', $2)`,
          [adminRoleId, fakeHash]
        )
      );
      const uqRegCheck = await expectPgError(client, 'sp_uq_reg', '23505', () =>
        client.query(
          `INSERT INTO vehicles (registration_number, vehicle_name, vehicle_type, seating_capacity)
           VALUES ('AP39-VERIFY-01', 'Duplicate Bus', 'BUS', 40)`
        )
      );
      record(
        'TEST 5',
        'Unique constraints prevent duplicate emails & registration numbers',
        uqEmailCheck.ok && uqRegCheck.ok,
        `email: ${uqEmailCheck.reason}; reg_no: ${uqRegCheck.reason}`
      );

      // TEST 6: CHECK constraints on vehicle capacity & GPS coordinates
      const capCheck = await expectPgError(client, 'sp_chk_cap', '23514', () =>
        client.query(
          `INSERT INTO vehicles (registration_number, vehicle_name, vehicle_type, seating_capacity)
           VALUES ('AP39-ZERO-01', 'Zero Seat Bus', 'BUS', 0)`
        )
      );
      const latCheck = await expectPgError(client, 'sp_chk_lat', '23514', () =>
        client.query(
          `INSERT INTO stops (stop_name, latitude, longitude)
           VALUES ('Bad Lat Stop', 95.0, 84.0)`
        )
      );
      record(
        'TEST 6',
        'CHECK constraints reject invalid capacity & GPS coordinates',
        capCheck.ok && latCheck.ok,
        `capacity: ${capCheck.reason}; latitude: ${latCheck.reason}`
      );

      // TEST 7: Duplicate stop_sequence within a route
      const seqCheck = await expectPgError(client, 'sp_uq_seq', '23505', () =>
        client.query(
          `INSERT INTO route_stops (route_id, stop_id, stop_sequence)
           VALUES ($1, $2, 1)`,
          [route.id, stopB.id]
        )
      );
      record(
        'TEST 7',
        'Unique route_stops prevents duplicate stop sequence in a route',
        seqCheck.ok,
        seqCheck.reason
      );

      // TEST 8: Insert & retrieve latest trip_locations record
      const trip = (
        await client.query(
          `INSERT INTO trips (route_id, vehicle_id, driver_id, trip_date, trip_status)
           VALUES ($1, $2, $3, CURRENT_DATE, 'IN_PROGRESS') RETURNING id`,
          [route.id, vehicle.id, driverProfile.id]
        )
      ).rows[0];

      await client.query(
        `INSERT INTO trip_locations (trip_id, latitude, longitude, speed, heading, recorded_at)
         VALUES
           ($1, 18.609500, 84.234500, 32.5, 180.0, NOW() - INTERVAL '2 minutes'),
           ($1, 18.590000, 84.210000, 41.2, 195.5, NOW())`,
        [trip.id]
      );

      const latestLocRes = await client.query(
        `SELECT latitude, longitude, speed
         FROM trip_locations
         WHERE trip_id = $1
         ORDER BY recorded_at DESC, id DESC
         LIMIT 1`,
        [trip.id]
      );
      const gpsOk =
        latestLocRes.rowCount === 1 && Number(latestLocRes.rows[0].latitude) === 18.59;
      record(
        'TEST 8',
        'Trip location insert & latest GPS retrieval',
        gpsOk,
        gpsOk ? `Latest latitude=${latestLocRes.rows[0].latitude}` : 'Unexpected latest location row'
      );

      // Create 3 temporary vehicle requests for overlap tests
      const reqIds = [];
      for (let i = 1; i <= 3; i += 1) {
        const row = (
          await client.query(
            `INSERT INTO vehicle_requests (requester_id, purpose, destination, travel_date, departure_time, expected_return_time, passenger_count, request_status)
             VALUES ($1, $2, 'Visakhapatnam', '2027-01-15', '09:00', '13:00', 4, 'APPROVED') RETURNING id`,
            [staffUser.id, `Verify Request ${i}`]
          )
        ).rows[0];
        reqIds.push(row.id);
      }

      // Active allocation 09:00 - 12:00 UTC
      await client.query(
        `INSERT INTO vehicle_allocations (request_id, vehicle_id, driver_id, booking_start, booking_end, allocation_status, allocated_by)
         VALUES ($1, $2, $3, '2027-01-15T09:00:00Z', '2027-01-15T12:00:00Z', 'CONFIRMED', $4)`,
        [reqIds[0], vehicle.id, driverProfile.id, adminUser.id]
      );

      // TEST 9: Overlapping active vehicle & driver allocations rejected (PG 23P01)
      const vehicleOverlapCheck = await expectPgError(client, 'sp_vehicle_overlap', '23P01', () =>
        client.query(
          `INSERT INTO vehicle_allocations (request_id, vehicle_id, driver_id, booking_start, booking_end, allocation_status, allocated_by)
           VALUES ($1, $2, NULL, '2027-01-15T11:00:00Z', '2027-01-15T14:00:00Z', 'RESERVED', $3)`,
          [reqIds[1], vehicle.id, adminUser.id]
        )
      );
      const driverOverlapCheck = await expectPgError(client, 'sp_driver_overlap', '23P01', () =>
        client.query(
          `INSERT INTO vehicle_allocations (request_id, vehicle_id, driver_id, booking_start, booking_end, allocation_status, allocated_by)
           VALUES ($1, $2, $3, '2027-01-15T11:00:00Z', '2027-01-15T14:00:00Z', 'RESERVED', $4)`,
          [reqIds[1], secondVehicle.id, driverProfile.id, adminUser.id]
        )
      );
      record(
        'TEST 9',
        'Overlapping active vehicle & driver allocations rejected by GiST exclusion',
        vehicleOverlapCheck.ok && driverOverlapCheck.ok,
        `vehicle: ${vehicleOverlapCheck.reason}; driver: ${driverOverlapCheck.reason}`
      );

      // TEST 10: Cancelled allocation does not block future booking
      await client.query(
        `INSERT INTO vehicle_allocations (request_id, vehicle_id, driver_id, booking_start, booking_end, allocation_status, allocated_by)
         VALUES ($1, $2, $3, '2027-01-16T09:00:00Z', '2027-01-16T12:00:00Z', 'CANCELLED', $4)`,
        [reqIds[1], vehicle.id, driverProfile.id, adminUser.id]
      );

      await client.query(
        `INSERT INTO vehicle_allocations (request_id, vehicle_id, driver_id, booking_start, booking_end, allocation_status, allocated_by)
         VALUES ($1, $2, $3, '2027-01-16T09:00:00Z', '2027-01-16T12:00:00Z', 'RESERVED', $4)`,
        [reqIds[2], vehicle.id, driverProfile.id, adminUser.id]
      );
      record(
        'TEST 10',
        'Cancelled allocations do not block subsequent bookings',
        true,
        'RESERVED booking succeeded on slot of CANCELLED allocation'
      );
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }

    // TEST 11: Migrations tracked in pgmigrations
    const migRes = await pool.query('SELECT name FROM pgmigrations ORDER BY id ASC');
    const appliedNames = new Set(migRes.rows.map((r) => r.name));
    const missingMigrations = EXPECTED_MIGRATIONS.filter((m) => !appliedNames.has(m));
    record(
      'TEST 11',
      'Migrations tracked in pgmigrations',
      missingMigrations.length === 0,
      missingMigrations.length === 0
        ? `Tracked ${migRes.rowCount} migration(s)`
        : `Missing: ${missingMigrations.join(', ')}`
    );

    // TEST 12: Health-check service reports connected
    const health = await getHealthStatus();
    const healthOk =
      health.httpStatus === 200 &&
      health.payload.success === true &&
      health.payload.database === 'connected';
    record(
      'TEST 12',
      'Backend health-check service verifies live PostgreSQL connection',
      healthOk,
      `HTTP ${health.httpStatus} — ${JSON.stringify(health.payload)}`
    );
  } catch (error) {
    console.error('Verification halted due to error:', error.message);
    process.exitCode = 1;
  } finally {
    await closeDatabasePool();
  }

  const failed = results.filter((r) => !r.passed);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} tests passed.`);
  if (failed.length > 0 || results.length < 12) {
    process.exitCode = 1;
  }
}

runVerification();
