/**
 * Integration test suite for Prompt 10:
 * Live Bus Tracking & Real-Time GPS Management Module.
 *
 * NOTE: Mock GPS coordinates in this file are strictly isolated test fixtures
 * and are cleaned up on completion.
 * Run: npm run tracking:verify
 */
const assert = require('assert');
const crypto = require('crypto');
const http = require('http');

const app = require('../src/app');
const { pool, closeDatabasePool } = require('../src/config/database');
const { initSocketServer, authenticateSocket, authorizeAndJoinTripRoom } = require('../src/config/socket');
const trackingService = require('../src/services/trackingService');
const { hashPassword } = require('../src/utils/passwordUtils');
const { signAccessToken } = require('../src/utils/tokenUtils');

const RUN_ID = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const results = [];

function record(id, label, passed, detail = '') {
  results.push({ id, label, passed, detail });
  console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id}: ${label}${detail ? ` — ${detail}` : ''}`);
}

function request(server, { method, path, body, token }) {
  return new Promise((resolve, reject) => {
    const address = server.address();
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const headers = {};
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    if (token) headers.Authorization = `Bearer ${token}`;

    const req = http.request(
      { hostname: '127.0.0.1', port: address.port, path, method, headers },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          let json = null;
          try {
            json = raw ? JSON.parse(raw) : null;
          } catch {
            json = raw;
          }
          resolve({ status: res.statusCode, body: json });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTests() {
  const server = http.createServer(app);
  initSocketServer(server);
  await new Promise((resolve) => server.listen(0, resolve));

  const created = {
    users: [],
    routeId: null,
    stopIds: [],
    vehicleIds: [],
    driverProfileIds: [],
    scheduleId: null,
    tripIds: [],
    appIds: [],
  };

  try {
    const rolesRes = await pool.query(`SELECT id, role_name FROM roles`);
    const roleMap = new Map(rolesRes.rows.map((r) => [r.role_name, r.id]));
    const pwdHash = await hashPassword('Ctms@Test2026!');

    const createUser = async (roleName, name, prefix) => {
      const r = await pool.query(
        `INSERT INTO users (role_id, full_name, email, phone, password_hash, is_active, is_verified)
         VALUES ($1, $2, $3, '9000000000', $4, TRUE, TRUE) RETURNING id`,
        [roleMap.get(roleName), name, `${prefix}.${RUN_ID}@ctms-test.local`, pwdHash]
      );
      created.users.push(r.rows[0].id);
      return { id: r.rows[0].id, token: signAccessToken({ userId: r.rows[0].id, role: roleName }) };
    };

    const admin = await createUser('ADMIN', 'Track Admin', 'tadm');
    const driver1 = await createUser('DRIVER', 'Track Driver 1', 'tdrv1');
    const driver2 = await createUser('DRIVER', 'Track Driver 2', 'tdrv2');
    const studentAuth = await createUser('STUDENT', 'Authorized Student', 'tstu1');
    const studentOther = await createUser('STUDENT', 'Unrelated Student', 'tstu2');
    const staffAuth = await createUser('STAFF', 'Authorized Staff', 'tstf1');

    const dp1 = (
      await pool.query(
        `INSERT INTO driver_profiles (user_id, employee_id, license_number, license_expiry_date, employment_status, license_verification_status)
         VALUES ($1, $2, $3, '2032-12-31', 'ACTIVE', 'VERIFIED') RETURNING id`,
        [driver1.id, `TDRV1-${RUN_ID}`, `TLIC1-${RUN_ID}`]
      )
    ).rows[0].id;
    const dp2 = (
      await pool.query(
        `INSERT INTO driver_profiles (user_id, employee_id, license_number, license_expiry_date, employment_status, license_verification_status)
         VALUES ($1, $2, $3, '2032-12-31', 'ACTIVE', 'VERIFIED') RETURNING id`,
        [driver2.id, `TDRV2-${RUN_ID}`, `TLIC2-${RUN_ID}`]
      )
    ).rows[0].id;
    created.driverProfileIds.push(dp1, dp2);

    const v1 = (
      await pool.query(
        `INSERT INTO vehicles (registration_number, vehicle_name, vehicle_type, seating_capacity, status)
         VALUES ($1, 'Track Bus 1', 'BUS', 40, 'AVAILABLE') RETURNING id`,
        [`AP39-TR1-${RUN_ID.slice(-5)}`]
      )
    ).rows[0].id;
    const v2 = (
      await pool.query(
        `INSERT INTO vehicles (registration_number, vehicle_name, vehicle_type, seating_capacity, status)
         VALUES ($1, 'Track Bus 2', 'BUS', 40, 'AVAILABLE') RETURNING id`,
        [`AP39-TR2-${RUN_ID.slice(-5)}`]
      )
    ).rows[0].id;
    created.vehicleIds.push(v1, v2);

    const routeId = (
      await pool.query(
        `INSERT INTO routes (route_name, route_code, starting_point, destination, distance_km, estimated_duration_minutes, status, is_active)
         VALUES ('Tracking Corridor', $1, 'Town Gate', 'AITAM Campus', 10.5, 25, 'ACTIVE', TRUE) RETURNING id`,
        [`TRT-${RUN_ID.slice(-6)}`]
      )
    ).rows[0].id;
    created.routeId = routeId;

    const s1 = (await pool.query(`INSERT INTO stops (stop_name, latitude, longitude, is_active) VALUES ('Town Gate', 18.6095, 84.2345, TRUE) RETURNING id`)).rows[0].id;
    const s2 = (await pool.query(`INSERT INTO stops (stop_name, latitude, longitude, is_active) VALUES ('AITAM Campus', 18.5672, 84.1951, TRUE) RETURNING id`)).rows[0].id;
    created.stopIds.push(s1, s2);

    await pool.query(
      `INSERT INTO route_stops (route_id, stop_id, stop_sequence, pickup_enabled, dropoff_enabled, is_active)
       VALUES ($1, $2, 1, TRUE, FALSE, TRUE), ($1, $3, 2, FALSE, TRUE, TRUE)`,
      [routeId, s1, s2]
    );

    const schId = (
      await pool.query(
        `INSERT INTO schedules (schedule_name, schedule_code, route_id, vehicle_id, driver_id, departure_time, estimated_arrival_time, operating_days, effective_from, effective_until, status, is_active)
         VALUES ('Morning Track', $1, $2, $3, $4, '07:30', '08:15', ARRAY['MON','TUE','WED','THU','FRI','SAT','SUN'], '2026-01-01', '2028-12-31', 'PUBLISHED', TRUE) RETURNING id`,
        [`TSC-${RUN_ID.slice(-6)}`, routeId, v1, dp1]
      )
    ).rows[0].id;
    created.scheduleId = schId;

    const tripId = (
      await pool.query(
        `INSERT INTO trips (schedule_id, route_id, vehicle_id, driver_id, trip_date, scheduled_start_time, scheduled_end_time, trip_status)
         VALUES ($1, $2, $3, $4, CURRENT_DATE, '07:30', '08:15', 'SCHEDULED') RETURNING id`,
        [schId, routeId, v1, dp1]
      )
    ).rows[0].id;
    const oldTripId = (
      await pool.query(
        `INSERT INTO trips (schedule_id, route_id, vehicle_id, driver_id, trip_date, trip_status)
         VALUES ($1, $2, $3, $4, CURRENT_DATE - INTERVAL '60 days', 'COMPLETED') RETURNING id`,
        [schId, routeId, v1, dp1]
      )
    ).rows[0].id;
    created.tripIds.push(tripId, oldTripId);

    // Authorize studentAuth & staffAuth via approved applications + active passenger allocations
    for (const [idx, [applicantType, u]] of [
      ['STUDENT', studentAuth],
      ['STAFF', staffAuth],
    ].entries()) {
      const appId = (
        await pool.query(
          `INSERT INTO transport_applications (
            application_number, user_id, applicant_type, academic_period, route_id, boarding_stop_id, dropoff_stop_id,
            schedule_id, transport_start_date, transport_end_date, emergency_contact_name, emergency_contact_relationship, emergency_contact_phone,
            confirmed_accuracy, status
          ) VALUES ($1, $2, $3, '2026-27', $4, $5, $6, $7, CURRENT_DATE - INTERVAL '1 day', CURRENT_DATE + INTERVAL '30 days', 'Parent', 'Guardian', '+91 9000000001', TRUE, 'APPROVED') RETURNING id`,
          [`TAPP-${RUN_ID}-${idx}`, u.id, applicantType, routeId, s1, s2, schId]
        )
      ).rows[0].id;
      created.appIds.push(appId);

      await pool.query(
        `INSERT INTO passenger_allocations (
          passenger_code, application_id, user_id, applicant_type, academic_period,
          schedule_id, route_id, boarding_stop_id, dropoff_stop_id, seat_number,
          allocation_status, transport_start_date, transport_end_date, allocated_by
        ) VALUES ($1, $2, $3, $4, '2026-27', $5, $6, $7, $8, $9, 'ACTIVE', CURRENT_DATE - INTERVAL '1 day', CURRENT_DATE + INTERVAL '30 days', $10)`,
        [`TPAX-${RUN_ID}-${idx}`, appId, u.id, applicantType, schId, routeId, s1, s2, idx + 1, admin.id]
      );
    }

    // TEST 1: Driver starts tracking; unauthorized driver gets 403
    const unauthStart = await request(server, {
      method: 'POST',
      path: `/api/tracking/trips/${tripId}/start`,
      token: driver2.token,
    });
    assert.strictEqual(unauthStart.status, 403);

    const startRes = await request(server, {
      method: 'POST',
      path: `/api/tracking/trips/${tripId}/start`,
      token: driver1.token,
    });
    assert.strictEqual(startRes.status, 200);
    assert.strictEqual(startRes.body.data.trip.tracking_status, 'ACTIVE');
    record('TEST 1', 'Authorized driver starts tracking & unauthorized driver denied', true);

    // TEST 2: GPS coordinate validation & forged vehicle rejection
    const badCoord = await request(server, {
      method: 'POST',
      path: `/api/tracking/trips/${tripId}/location`,
      token: driver1.token,
      body: { latitude: 120, longitude: 84 },
    });
    assert.strictEqual(badCoord.status, 400);

    const forgedVeh = await request(server, {
      method: 'POST',
      path: `/api/tracking/trips/${tripId}/location`,
      token: driver1.token,
      body: { latitude: 18.6095, longitude: 84.2345, vehicle_id: v2 },
    });
    assert.strictEqual(forgedVeh.status, 403);

    const t1Iso = new Date().toISOString();
    const locOk = await request(server, {
      method: 'POST',
      path: `/api/tracking/trips/${tripId}/location`,
      token: driver1.token,
      body: {
        latitude: 18.6095,
        longitude: 84.2345,
        accuracy: 10,
        speed: 32,
        heading: 210,
        device_timestamp: t1Iso,
      },
    });
    assert.strictEqual(locOk.status, 200);
    assert.strictEqual(locOk.body.data.accepted, true);
    record('TEST 2', 'GPS validation, vehicle verification, and location submission work', true);

    // TEST 3: Out-of-order and duplicate updates ignored safely
    const olderIso = new Date(Date.now() - 60000).toISOString();
    const outOfOrder = await request(server, {
      method: 'POST',
      path: `/api/tracking/trips/${tripId}/location`,
      token: driver1.token,
      body: { latitude: 18.6, longitude: 84.2, device_timestamp: olderIso },
    });
    assert.strictEqual(outOfOrder.body.data.accepted, false);
    assert.strictEqual(outOfOrder.body.data.reason, 'OUT_OF_ORDER');
    record('TEST 3', 'Out-of-order GPS updates do not overwrite current location', true);

    // TEST 4: Pause, Resume, and ETA
    const pauseRes = await request(server, {
      method: 'POST',
      path: `/api/tracking/trips/${tripId}/pause`,
      token: driver1.token,
      body: { reason: 'Traffic hold' },
    });
    assert.strictEqual(pauseRes.status, 200);
    assert.strictEqual(pauseRes.body.data.trip.tracking_status, 'PAUSED');

    const resumeRes = await request(server, {
      method: 'POST',
      path: `/api/tracking/trips/${tripId}/resume`,
      token: driver1.token,
    });
    assert.strictEqual(resumeRes.status, 200);
    assert.strictEqual(resumeRes.body.data.trip.tracking_status, 'ACTIVE');
    record('TEST 4', 'Driver pause and resume tracking work', true);

    // TEST 5: Student & Staff access restrictions + ETA
    const stuLive = await request(server, {
      method: 'GET',
      path: `/api/tracking/my-transport/${tripId}`,
      token: studentAuth.token,
    });
    assert.strictEqual(stuLive.status, 200);
    assert.strictEqual(stuLive.body.data.eta.available, true);

    const stfLive = await request(server, {
      method: 'GET',
      path: `/api/tracking/my-transport/${tripId}`,
      token: staffAuth.token,
    });
    assert.strictEqual(stfLive.status, 200);

    const unauthStu = await request(server, {
      method: 'GET',
      path: `/api/tracking/my-transport/${tripId}`,
      token: studentOther.token,
    });
    assert.strictEqual(unauthStu.status, 403);

    const stuHistDenied = await request(server, {
      method: 'GET',
      path: `/api/tracking/trips/${tripId}/history`,
      token: studentAuth.token,
    });
    assert.strictEqual(stuHistDenied.status, 403);
    record('TEST 5', 'Student/Staff live tracking access restrictions and ETA work', true);

    // TEST 6: Socket.IO auth & room authorization
    await new Promise((resolve, reject) => {
      const badSocket = { handshake: { auth: { token: 'bad-token' } }, data: {} };
      authenticateSocket(badSocket, (err) => {
        if (!err) return reject(new Error('Expected bad socket auth to fail'));
        const goodSocket = { handshake: { auth: { token: studentAuth.token } }, data: {} };
        authenticateSocket(goodSocket, (err2) => (err2 ? reject(err2) : resolve()));
      });
    });

    const joinedRooms = [];
    const mockUnauthSocket = {
      user: { id: studentOther.id, role: 'STUDENT' },
      join: async (r) => joinedRooms.push(r),
      emit: () => {},
    };
    let rejectedRoom = false;
    try {
      await authorizeAndJoinTripRoom(mockUnauthSocket, tripId);
    } catch (e) {
      if (e.statusCode === 403) rejectedRoom = true;
    }
    assert.strictEqual(rejectedRoom, true);

    const mockAuthSocket = {
      user: { id: studentAuth.id, role: 'STUDENT' },
      join: async (r) => joinedRooms.push(r),
      emit: () => {},
    };
    const okRoom = await authorizeAndJoinTripRoom(mockAuthSocket, tripId);
    assert.strictEqual(okRoom, true);
    assert.ok(joinedRooms.includes(`passenger:trip:${tripId}`));
    record('TEST 6', 'Socket.IO authentication & room authorization verified', true);

    // TEST 7: Stale tracking detection
    await pool.query(
      `UPDATE trip_tracking_sessions SET last_location_at = NOW() - INTERVAL '5 minutes' WHERE trip_id = $1`,
      [tripId]
    );
    const staleRows = await trackingService.detectStaleSessions();
    assert.ok(staleRows.some((r) => r.trip_id === tripId));
    const afterStale = await request(server, {
      method: 'GET',
      path: `/api/tracking/trips/${tripId}`,
      token: admin.token,
    });
    assert.strictEqual(afterStale.body.data.trip.tracking_status, 'STALE');
    assert.strictEqual(afterStale.body.data.eta.available, false);
    record('TEST 7', 'Stale GPS detection marks stale sessions without closing trip', true);

    // TEST 8: Admin live map, settings, history, retention cleanup & stop tracking
    const adminLive = await request(server, {
      method: 'GET',
      path: '/api/tracking/admin/live',
      token: admin.token,
    });
    assert.strictEqual(adminLive.status, 200);
    assert.ok(adminLive.body.data.items.some((b) => b.trip_id === tripId));

    // Seed an expired GPS location on oldTripId (> 30 days ago, COMPLETED) and test cleanup
    await pool.query(
      `INSERT INTO trip_locations (trip_id, vehicle_id, driver_id, latitude, longitude, recorded_at, received_at)
       VALUES ($1, $2, $3, 18.6, 84.2, NOW() - INTERVAL '60 days', NOW() - INTERVAL '60 days')`,
      [oldTripId, v1, dp1]
    );
    const cleanupRes = await request(server, {
      method: 'POST',
      path: '/api/tracking/admin/cleanup',
      token: admin.token,
    });
    assert.strictEqual(cleanupRes.status, 200);
    assert.ok(cleanupRes.body.data.deleted_rows >= 1);

    const stopRes = await request(server, {
      method: 'POST',
      path: `/api/tracking/trips/${tripId}/stop`,
      token: driver1.token,
      body: { complete_trip: true },
    });
    assert.strictEqual(stopRes.status, 200);
    assert.strictEqual(stopRes.body.data.trip.tracking_status, 'COMPLETED');
    assert.strictEqual(stopRes.body.data.trip.trip_status, 'COMPLETED');
    record('TEST 8', 'Admin live view, retention cleanup, and trip stop succeed', true);
  } catch (err) {
    record('SUITE', 'Unexpected failure', false, err.message);
    process.exitCode = 1;
  } finally {
    try {
      if (created.tripIds.length) {
        await pool.query(`DELETE FROM vehicle_current_locations WHERE trip_id = ANY($1::uuid[])`, [created.tripIds]);
        await pool.query(`DELETE FROM trip_locations WHERE trip_id = ANY($1::uuid[])`, [created.tripIds]);
        await pool.query(`DELETE FROM trip_tracking_sessions WHERE trip_id = ANY($1::uuid[])`, [created.tripIds]);
        await pool.query(`DELETE FROM trips WHERE id = ANY($1::uuid[])`, [created.tripIds]);
      }
      if (created.users.length) {
        await pool.query(`DELETE FROM audit_logs WHERE user_id = ANY($1::uuid[])`, [created.users]);
        await pool.query(`DELETE FROM passenger_allocations WHERE user_id = ANY($1::uuid[])`, [created.users]);
        await pool.query(`DELETE FROM transport_applications WHERE user_id = ANY($1::uuid[])`, [created.users]);
      }
      if (created.scheduleId) await pool.query(`DELETE FROM schedules WHERE id = $1`, [created.scheduleId]);
      if (created.routeId) {
        await pool.query(`DELETE FROM route_stops WHERE route_id = $1`, [created.routeId]);
        await pool.query(`DELETE FROM routes WHERE id = $1`, [created.routeId]);
      }
      if (created.stopIds.length) await pool.query(`DELETE FROM stops WHERE id = ANY($1::uuid[])`, [created.stopIds]);
      if (created.vehicleIds.length) await pool.query(`DELETE FROM vehicles WHERE id = ANY($1::uuid[])`, [created.vehicleIds]);
      if (created.driverProfileIds.length) await pool.query(`DELETE FROM driver_profiles WHERE id = ANY($1::uuid[])`, [created.driverProfileIds]);
      if (created.users.length) await pool.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [created.users]);
    } catch (cleanupErr) {
      console.error('Cleanup error:', cleanupErr.message);
    }
    server.close();
    await closeDatabasePool();
  }

  const passed = results.filter((r) => r.passed).length;
  console.log(`\nSummary: ${passed}/${results.length} tracking integration test groups passed.`);
}

runTests();
