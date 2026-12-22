/**
 * Phase 1 Comprehensive Security Integration Test Suite:
 * Verifies authentication, JWT rejection, account suspension enforcement, RBAC,
 * IDOR protection (student/driver), attendance isolation, Socket.IO room authorization
 * and rate limits, SQL injection resistance, API rate limiting, and zero PII/secret leakage.
 *
 * Uses isolated RUN_ID fixtures cleaned up in finally.
 * Run: npm run security:verify
 */
const assert = require('assert');
const crypto = require('crypto');
const http = require('http');
const jwt = require('jsonwebtoken');

const env = require('../src/config/env');
const app = require('../src/app');
const { pool, closeDatabasePool } = require('../src/config/database');
const {
  initSocketServer,
  authenticateSocket,
  authorizeAndJoinTripRoom,
  attachSocketHandlers,
} = require('../src/config/socket');
const { hashPassword } = require('../src/utils/passwordUtils');
const { signAccessToken } = require('../src/utils/tokenUtils');
const {
  generatePassVerificationToken,
  hashPassToken,
  encryptPassToken,
} = require('../src/utils/passTokenUtils');

const RUN_ID = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const TEST_PASSWORD = 'Ctms@SecTest2026!';
const results = [];

function record(id, label, passed, detail = '') {
  results.push({ id, label, passed, detail });
  console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id}: ${label}${detail ? ` — ${detail}` : ''}`);
}

function request(server, { method, path, body, token, headers = {} }) {
  return new Promise((resolve, reject) => {
    const address = server.address();
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const reqHeaders = { ...headers };
    if (payload) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }
    if (token) reqHeaders.Authorization = `Bearer ${token}`;

    const req = http.request(
      { hostname: '127.0.0.1', port: address.port, path, method, headers: reqHeaders },
      (res) => {
        let raw = '';
        res.on('data', (c) => {
          raw += c;
        });
        res.on('end', () => {
          let json = null;
          try {
            json = raw ? JSON.parse(raw) : null;
          } catch {
            json = raw;
          }
          resolve({ status: res.statusCode, headers: res.headers, body: json, raw });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function makeMockSocket(token) {
  const events = {};
  const handlers = {};
  const joinedRooms = new Set();
  return {
    handshake: { auth: token ? { token } : {}, headers: {} },
    data: {},
    events,
    joinedRooms,
    disconnected: false,
    join(room) {
      joinedRooms.add(room);
      return Promise.resolve();
    },
    leave(room) {
      joinedRooms.delete(room);
    },
    emit(ev, payload) {
      events[ev] = events[ev] || [];
      events[ev].push(payload);
    },
    on(ev, fn) {
      handlers[ev] = fn;
    },
    trigger(ev, payload, ack) {
      return handlers[ev] ? handlers[ev](payload, ack) : Promise.resolve();
    },
    disconnect() {
      this.disconnected = true;
    },
  };
}

async function runTests() {
  const server = http.createServer(app);
  initSocketServer(server);
  await new Promise((resolve) => server.listen(0, resolve));

  const created = {
    users: [],
    routeId: null,
    stopIds: [],
    vehicleId: null,
    driverProfileIds: [],
    scheduleId: null,
    tripId: null,
    appIds: [],
  };

  try {
    const rolesRes = await pool.query(`SELECT id, role_name FROM roles`);
    const roleMap = new Map(rolesRes.rows.map((r) => [r.role_name, r.id]));
    const pwdHash = await hashPassword(TEST_PASSWORD);

    const createUser = async (roleName, name, prefix) => {
      const email = `${prefix}.${RUN_ID}@ctms-test.local`;
      const r = await pool.query(
        `INSERT INTO users (role_id, full_name, email, phone, password_hash, is_active, account_status, is_verified)
         VALUES ($1, $2, $3, '9000000000', $4, TRUE, 'ACTIVE', TRUE) RETURNING id`,
        [roleMap.get(roleName), name, email, pwdHash]
      );
      created.users.push(r.rows[0].id);
      return {
        id: r.rows[0].id,
        email,
        role: roleName,
        token: signAccessToken({ userId: r.rows[0].id, role: roleName }),
      };
    };

    const admin = await createUser('ADMIN', 'Sec Admin', 'secadm');
    const student1 = await createUser('STUDENT', 'Sec Student 1', 'secstu1');
    const student2 = await createUser('STUDENT', 'Sec Student 2', 'secstu2');
    const staff1 = await createUser('STAFF', 'Sec Staff 1', 'secstf1');
    const driver1 = await createUser('DRIVER', 'Sec Driver 1', 'secdrv1');
    const driver2 = await createUser('DRIVER', 'Sec Driver 2', 'secdrv2');

    await pool.query(
      `INSERT INTO student_profiles (user_id, student_registration_number, department, academic_year, semester, section)
       VALUES ($1, $3, 'CSE', '2026-27', 6, 'A'), ($2, $4, 'ECE', '2026-27', 4, 'B')`,
      [student1.id, student2.id, `SREG1-${RUN_ID}`, `SREG2-${RUN_ID}`]
    );
    await pool.query(
      `INSERT INTO staff_profiles (user_id, employee_id, department, designation) VALUES ($1, $2, 'CSE', 'Professor')`,
      [staff1.id, `SEMP1-${RUN_ID}`]
    );
    const dp1 = (
      await pool.query(
        `INSERT INTO driver_profiles (user_id, employee_id, license_number, license_expiry_date, employment_status, license_verification_status)
         VALUES ($1, $2, $3, '2032-12-31', 'ACTIVE', 'VERIFIED') RETURNING id`,
        [driver1.id, `SDRV1-${RUN_ID}`, `SLIC1-${RUN_ID}`]
      )
    ).rows[0].id;
    const dp2 = (
      await pool.query(
        `INSERT INTO driver_profiles (user_id, employee_id, license_number, license_expiry_date, employment_status, license_verification_status)
         VALUES ($1, $2, $3, '2032-12-31', 'ACTIVE', 'VERIFIED') RETURNING id`,
        [driver2.id, `SDRV2-${RUN_ID}`, `SLIC2-${RUN_ID}`]
      )
    ).rows[0].id;
    created.driverProfileIds.push(dp1, dp2);

    const v1 = (
      await pool.query(
        `INSERT INTO vehicles (registration_number, vehicle_name, vehicle_type, seating_capacity, status)
         VALUES ($1, 'Sec Bus', 'BUS', 40, 'AVAILABLE') RETURNING id`,
        [`AP30SEC${RUN_ID.slice(-4)}`]
      )
    ).rows[0].id;
    created.vehicleId = v1;

    const route = (
      await pool.query(
        `INSERT INTO routes (route_name, route_code, starting_point, destination, status, is_active)
         VALUES ($1, $2, 'Campus', 'Town', 'ACTIVE', TRUE) RETURNING id`,
        [`Sec Route ${RUN_ID}`, `SR-${RUN_ID.slice(-5)}`]
      )
    ).rows[0].id;
    created.routeId = route;

    const stop1 = (
      await pool.query(`INSERT INTO stops (stop_name, stop_code, latitude, longitude) VALUES ($1, $2, 18.56, 84.19) RETURNING id`, [
        `Sec Stop 1 ${RUN_ID}`,
        `SS1-${RUN_ID.slice(-4)}`,
      ])
    ).rows[0].id;
    const stop2 = (
      await pool.query(`INSERT INTO stops (stop_name, stop_code, latitude, longitude) VALUES ($1, $2, 18.58, 84.21) RETURNING id`, [
        `Sec Stop 2 ${RUN_ID}`,
        `SS2-${RUN_ID.slice(-4)}`,
      ])
    ).rows[0].id;
    created.stopIds.push(stop1, stop2);
    await pool.query(
      `INSERT INTO route_stops (route_id, stop_id, stop_sequence, pickup_enabled, dropoff_enabled, is_active)
       VALUES ($1, $2, 1, TRUE, TRUE, TRUE), ($1, $3, 2, TRUE, TRUE, TRUE)`,
      [route, stop1, stop2]
    );

    const scheduleFrom = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const scheduleUntil = new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10);
    const appStart = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
    const appEnd = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    const sch = (
      await pool.query(
        `INSERT INTO schedules (route_id, vehicle_id, driver_id, schedule_name, schedule_code, schedule_type,
         departure_time, estimated_arrival_time, operating_days, effective_from, effective_until, status, is_active)
         VALUES ($1, $2, $3, $4, $5, 'MORNING', '07:30', '08:30', ARRAY['MON','TUE','WED','THU','FRI','SAT','SUN'], $6, $7, 'ACTIVE', TRUE)
         RETURNING id`,
        [route, v1, dp1, `Sec Sch ${RUN_ID}`, `SSCH-${RUN_ID.slice(-4)}`, scheduleFrom, scheduleUntil]
      )
    ).rows[0].id;
    created.scheduleId = sch;

    const tripId = (
      await pool.query(
        `INSERT INTO trips (schedule_id, route_id, vehicle_id, driver_id, trip_date, scheduled_start_time, scheduled_end_time, trip_status)
         VALUES ($1, $2, $3, $4, CURRENT_DATE, '07:30', '08:30', 'SCHEDULED') RETURNING id`,
        [sch, route, v1, dp1]
      )
    ).rows[0].id;
    created.tripId = tripId;

    // 1. Successful login
    const okLogin = await request(server, {
      method: 'POST',
      path: '/api/auth/login',
      body: { email: student1.email, password: TEST_PASSWORD },
    });
    assert.strictEqual(okLogin.status, 200);
    assert.ok(okLogin.body.data.access_token);
    assert.strictEqual(okLogin.body.data.user.password_hash, undefined);
    record('SEC 1', 'Successful login returns JWT & excludes password_hash', true);

    // 2. Invalid login rejected
    const badLogin = await request(server, {
      method: 'POST',
      path: '/api/auth/login',
      body: { email: student1.email, password: 'WrongPassword!1' },
    });
    assert.strictEqual(badLogin.status, 401);
    record('SEC 2', 'Invalid login rejected with HTTP 401', true);

    // 3. Expired JWT rejected
    const expiredJwt = jwt.sign(
      { sub: student1.id, role: 'STUDENT', jti: crypto.randomUUID() },
      env.auth.jwtAccessSecret,
      { algorithm: 'HS256', expiresIn: '-5s', issuer: 'ctms-api', audience: 'ctms-clients' }
    );
    const expRes = await request(server, { method: 'GET', path: '/api/auth/me', token: expiredJwt });
    assert.strictEqual(expRes.status, 401);
    record('SEC 3', 'Expired JWT rejected with HTTP 401', true);

    // 4. Tampered / invalid JWT rejected
    const wrongSecretJwt = jwt.sign(
      { sub: admin.id, role: 'ADMIN', jti: crypto.randomUUID() },
      'wrong-secret-key-for-tamper-verification-1234',
      { algorithm: 'HS256', expiresIn: '15m', issuer: 'ctms-api', audience: 'ctms-clients' }
    );
    const tamperRes = await request(server, { method: 'GET', path: '/api/auth/me', token: wrongSecretJwt });
    assert.strictEqual(tamperRes.status, 401);
    record('SEC 4', 'Invalid/tampered JWT rejected with HTTP 401', true);

    // 5. Suspended account rejected on login, existing JWT, and Socket.IO
    await pool.query(`UPDATE users SET account_status = 'SUSPENDED' WHERE id = $1`, [student2.id]);
    const suspLogin = await request(server, {
      method: 'POST',
      path: '/api/auth/login',
      body: { email: student2.email, password: TEST_PASSWORD },
    });
    assert.strictEqual(suspLogin.status, 403);
    const suspJwt = await request(server, { method: 'GET', path: '/api/auth/me', token: student2.token });
    assert.strictEqual(suspJwt.status, 403);
    const suspSock = makeMockSocket(student2.token);
    let sockErr = null;
    await authenticateSocket(suspSock, (e) => { sockErr = e; });
    assert.ok(sockErr, 'Expected suspended user socket rejection');
    await pool.query(`UPDATE users SET account_status = 'ACTIVE', is_active = TRUE WHERE id = $1`, [student2.id]);
    record('SEC 5', 'Suspended account rejected on login, active JWT, and Socket.IO', true);

    // 6. Missing authentication rejected across endpoints
    for (const p of ['/api/auth/me', '/api/transport-applications/me', '/api/admin/system/users', '/api/tracking/my-transport']) {
      const noAuth = await request(server, { method: 'GET', path: p });
      assert.strictEqual(noAuth.status, 401, `Expected 401 on ${p}`);
    }
    record('SEC 6', 'Missing authentication returns 401', true);

    // 7. Unauthorized role rejection (RBAC)
    const roleDeniedChecks = [
      { path: '/api/vehicles', token: student1.token },
      { path: '/api/drivers', token: staff1.token },
      { path: '/api/admin/system/settings', token: driver1.token },
      { path: '/api/transport-applications/me', token: driver1.token },
    ];
    for (const c of roleDeniedChecks) {
      const r = await request(server, { method: 'GET', path: c.path, token: c.token });
      assert.strictEqual(r.status, 403, `Expected 403 on ${c.path}`);
    }
    record('SEC 7', 'Role-based access control enforces 403 across endpoints', true);

    // Seed Student 1 application, passenger allocation, and pass for IDOR/Socket/Attendance checks
    const app1Res = await request(server, {
      method: 'POST',
      path: '/api/transport-applications',
      token: student1.token,
      body: {
        academic_period: `2026-27-${RUN_ID}`,
        route_id: route,
        boarding_stop_id: stop1,
        dropoff_stop_id: stop2,
        schedule_id: sch,
        transport_start_date: appStart,
        transport_end_date: appEnd,
        emergency_contact_name: 'Parent',
        emergency_contact_relationship: 'Father',
        emergency_contact_phone: '9876543210',
        confirmed_accuracy: true,
        submit: true,
      },
    });
    assert.strictEqual(
      app1Res.status,
      201,
      `Expected HTTP 201 on POST /api/transport-applications, got ${app1Res.status}: ${JSON.stringify(app1Res.body)}`
    );
    assert.ok(
      app1Res.body?.data?.application?.id,
      `Missing data.application.id in create application response: ${JSON.stringify(app1Res.body)}`
    );
    const app1Id = app1Res.body.data.application.id;
    created.appIds.push(app1Id);

    const approve1 = await request(server, {
      method: 'POST',
      path: `/api/admin/transport-applications/${app1Id}/approve`,
      token: admin.token,
      body: { admin_notes: 'Security test approval' },
    });
    assert.strictEqual(
      approve1.status,
      200,
      `Expected HTTP 200 on approve, got ${approve1.status}: ${JSON.stringify(approve1.body)}`
    );
    const approvedApp = approve1.body?.data?.application;
    assert.ok(
      approvedApp && approvedApp.status === 'APPROVED',
      `Expected APPROVED application object in data.application, got: ${JSON.stringify(approve1.body)}`
    );
    assert.ok(
      approvedApp.pass_id && approvedApp.allocation_id,
      `Expected pass_id and allocation_id on approved application, got: ${JSON.stringify(approvedApp)}`
    );
    const pass1Id = approvedApp.pass_id;
    const alloc1Id = approvedApp.allocation_id;

    // 8. Student 2 cannot access Student 1's application or transport pass QR
    const idorApp = await request(server, {
      method: 'GET',
      path: `/api/transport-applications/${app1Id}`,
      token: student2.token,
    });
    const idorPassQr = await request(server, {
      method: 'GET',
      path: `/api/transport-passes/${pass1Id}/qr`,
      token: student2.token,
    });
    assert.strictEqual(idorApp.status, 403);
    assert.strictEqual(idorPassQr.status, 403);
    record('SEC 8', 'Student cannot access another student application or pass QR (IDOR blocked)', true);

    // 9. Unassigned Driver 2 cannot start tracking or view roster for Driver 1 trip
    const unauthStart = await request(server, {
      method: 'POST',
      path: `/api/tracking/trips/${tripId}/start`,
      token: driver2.token,
    });
    const unauthRoster = await request(server, {
      method: 'GET',
      path: `/api/driver/trips/${tripId}/attendance`,
      token: driver2.token,
    });
    assert.strictEqual(unauthStart.status, 403);
    assert.strictEqual(unauthRoster.status, 403);
    record('SEC 9', 'Unassigned driver blocked from starting trip tracking or viewing roster', true);

    // 10. Unauthorized attendance modification rejected (Student & Unassigned Driver)
    for (const badActor of [student1.token, staff1.token, driver2.token]) {
      const r = await request(server, {
        method: 'POST',
        path: `/api/driver/trips/${tripId}/attendance`,
        token: badActor,
        body: { passenger_allocation_id: alloc1Id, attendance_status: 'BOARDED' },
      });
      assert.strictEqual(r.status, 403);
    }
    record('SEC 10', 'Unauthorized attendance modification rejected with HTTP 403', true);

    // 11. Unauthorized Socket.IO private trip room access & expired token rejection
    const sockStu2 = makeMockSocket(student2.token);
    let sockStu2AuthErr;
    await new Promise((resolve) =>
      authenticateSocket(sockStu2, (err) => {
        sockStu2AuthErr = err;
        resolve();
      })
    );
    assert.strictEqual(sockStu2AuthErr, undefined, `Expected student2 socket auth to succeed, got: ${sockStu2AuthErr?.message}`);
    let roomDenied = false;
    try {
      await authorizeAndJoinTripRoom(sockStu2, tripId);
    } catch (e) {
      roomDenied = e.statusCode === 403;
    }
    assert.strictEqual(roomDenied, true);

    // Also test runtime expired JWT rejection on active socket handler
    const sockDrv1 = makeMockSocket(driver1.token);
    let sockDrvAuthErr;
    await new Promise((resolve) =>
      authenticateSocket(sockDrv1, (err) => {
        sockDrvAuthErr = err;
        resolve();
      })
    );
    assert.strictEqual(sockDrvAuthErr, undefined, `Expected driver1 socket auth to succeed, got: ${sockDrvAuthErr?.message}`);
    attachSocketHandlers({}, sockDrv1);
    sockDrv1.data.tokenExpMs = Date.now() - 1000;
    let ackRes = null;
    await sockDrv1.trigger('tracking:location', { trip_id: tripId, latitude: 18.56, longitude: 84.19 }, (ack) => {
      ackRes = ack;
    });
    assert.strictEqual(ackRes.success, false);
    assert.strictEqual(ackRes.code, 401);
    assert.strictEqual(sockDrv1.disconnected, true);
    record('SEC 11', 'Unauthorized Socket.IO room access & expired token enforcement verified', true);

    // 12. SQL injection-resistant query handling & malformed UUID handling
    const sqliUsers = await request(server, {
      method: 'GET',
      path: `/api/admin/system/users?search=${encodeURIComponent("' OR 1=1; DROP TABLE users;--")}`,
      token: admin.token,
    });
    assert.strictEqual(sqliUsers.status, 200);
    assert.strictEqual(sqliUsers.body.data.items.length, 0);

    const badUuidReq = await request(server, {
      method: 'GET',
      path: `/api/vehicles/${encodeURIComponent("' OR 1=1 --")}`,
      token: admin.token,
    });
    assert.strictEqual(badUuidReq.status, 400);
    assert.ok(!badUuidReq.raw.includes('syntax'), 'No PostgreSQL error details leaked');
    record('SEC 12', 'SQL injection payloads & invalid UUIDs handled safely without leakage', true);

    // 13. Rate limiting enforces HTTP 429 after rapid login failures (isolated test IP)
    let hit429 = false;
    for (let i = 0; i < 12; i += 1) {
      const rl = await request(server, {
        method: 'POST',
        path: '/api/auth/login',
        body: { email: student1.email, password: 'WrongPassword!1' },
        headers: { 'X-Forwarded-For': '203.0.113.99' },
      });
      if (rl.status === 429) {
        hit429 = true;
        break;
      }
    }
    assert.strictEqual(hit429, true, 'Expected HTTP 429 on excessive login attempts');
    record('SEC 13', 'Login rate limiter triggers HTTP 429 on brute-force attempts', true);

    // 14. Sensitive data never leaked in API responses
    const meRes = await request(server, { method: 'GET', path: '/api/auth/me', token: student1.token });
    const usersRes = await request(server, { method: 'GET', path: `/api/admin/system/users?search=${RUN_ID}`, token: admin.token });
    const healthRes = await request(server, { method: 'GET', path: '/api/health/ready' });
    const combinedJson = JSON.stringify({ me: meRes.body, users: usersRes.body, health: healthRes.body });
    for (const forbidden of ['password_hash', 'jwtAccessSecret', 'passTokenSecret', 'PGPASSWORD', '$2b$']) {
      assert.ok(!combinedJson.includes(forbidden), `Forbidden secret indicator leaked: ${forbidden}`);
    }
    record('SEC 14', 'Zero sensitive fields/secrets exposed across API responses', true);
  } catch (err) {
    record('SUITE', 'Unexpected failure', false, err.stack || err.message);
    process.exitCode = 1;
  } finally {
    const client = await pool.connect().catch(() => null);
    if (client) {
      try {
        await client.query('BEGIN');
        if (created.tripId) {
          await client.query(`DELETE FROM trip_locations WHERE trip_id = $1`, [created.tripId]);
          await client.query(`DELETE FROM trip_tracking_sessions WHERE trip_id = $1`, [created.tripId]);
          await client.query(`DELETE FROM trips WHERE id = $1`, [created.tripId]);
        }
        if (created.appIds.length) {
          await client.query(
            `DELETE FROM transport_passes WHERE passenger_allocation_id IN (SELECT id FROM passenger_allocations WHERE application_id = ANY($1::uuid[]))`,
            [created.appIds]
          );
          await client.query(`DELETE FROM passenger_allocations WHERE application_id = ANY($1::uuid[])`, [created.appIds]);
          await client.query(`DELETE FROM transport_application_history WHERE application_id = ANY($1::uuid[])`, [created.appIds]);
          await client.query(`DELETE FROM transport_applications WHERE id = ANY($1::uuid[])`, [created.appIds]);
        }
        if (created.scheduleId) await client.query(`DELETE FROM schedules WHERE id = $1`, [created.scheduleId]);
        if (created.routeId) {
          await client.query(`DELETE FROM route_stops WHERE route_id = $1`, [created.routeId]);
          await client.query(`DELETE FROM routes WHERE id = $1`, [created.routeId]);
        }
        if (created.stopIds.length) await client.query(`DELETE FROM stops WHERE id = ANY($1::uuid[])`, [created.stopIds]);
        if (created.vehicleId) await client.query(`DELETE FROM vehicles WHERE id = $1`, [created.vehicleId]);
        if (created.driverProfileIds.length) await client.query(`DELETE FROM driver_profiles WHERE id = ANY($1::uuid[])`, [created.driverProfileIds]);
        if (created.users.length) {
          await client.query(`DELETE FROM audit_logs WHERE user_id = ANY($1::uuid[]) OR entity_id = ANY($2::text[])`, [created.users, created.users.map(String)]);
          await client.query(`DELETE FROM notification_outbox WHERE user_id = ANY($1::uuid[])`, [created.users]);
          await client.query(`DELETE FROM notifications WHERE user_id = ANY($1::uuid[])`, [created.users]);
          await client.query(`DELETE FROM refresh_tokens WHERE user_id = ANY($1::uuid[])`, [created.users]);
          await client.query(`DELETE FROM student_profiles WHERE user_id = ANY($1::uuid[])`, [created.users]);
          await client.query(`DELETE FROM staff_profiles WHERE user_id = ANY($1::uuid[])`, [created.users]);
          await client.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [created.users]);
        }
        await client.query('COMMIT');
      } catch (cleanupErr) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Cleanup error:', cleanupErr.message);
      } finally {
        client.release();
      }
    }
    server.close();
    await closeDatabasePool();
  }

  const passed = results.filter((r) => r.passed).length;
  console.log(`\nSummary: ${passed}/${results.length} security integration assertions passed.`);
}

runTests();
