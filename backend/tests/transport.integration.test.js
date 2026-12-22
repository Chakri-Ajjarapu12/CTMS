/**
 * End-to-end integration test suite for Prompt 9:
 * Student & Staff Transportation Registration & Pass Management Module.
 *
 * Creates isolated fixtures tagged with RUN_ID and cleans up all created rows in finally.
 * Run: npm run transport:verify
 */
const assert = require('assert');
const crypto = require('crypto');
const http = require('http');

const app = require('../src/app');
const { pool, closeDatabasePool } = require('../src/config/database');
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
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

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
  const server = app.listen(0);
  const createdIds = {
    users: [],
    routeId: null,
    stopIds: [],
    vehicleId: null,
    driverProfileId: null,
    scheduleIds: [],
  };

  try {
    const rolesRes = await pool.query(`SELECT id, role_name FROM roles`);
    const roleMap = new Map(rolesRes.rows.map((r) => [r.role_name, r.id]));
    const pwdHash = await hashPassword('Ctms@Test2026!');

    const createUser = async (roleName, name, emailPrefix) => {
      const res = await pool.query(
        `INSERT INTO users (role_id, full_name, email, phone, password_hash, is_active, is_verified)
         VALUES ($1, $2, $3, '9000000000', $4, TRUE, TRUE) RETURNING id`,
        [roleMap.get(roleName), name, `${emailPrefix}.${RUN_ID}@ctms-test.local`, pwdHash]
      );
      createdIds.users.push(res.rows[0].id);
      return {
        id: res.rows[0].id,
        token: signAccessToken({ userId: res.rows[0].id, role: roleName }),
      };
    };

    const admin = await createUser('ADMIN', 'Test Admin', 'admin');
    const student1 = await createUser('STUDENT', 'Test Student One', 'stu1');
    const student2 = await createUser('STUDENT', 'Test Student Two', 'stu2');
    const student3 = await createUser('STUDENT', 'Test Student Three', 'stu3');
    const staff1 = await createUser('STAFF', 'Test Staff One', 'staff1');
    const driver = await createUser('DRIVER', 'Test Driver', 'drv');

    await pool.query(
      `INSERT INTO student_profiles (user_id, student_registration_number, department, academic_year, semester, section)
       VALUES ($1, $4, 'CSE', '2026-27', 5, 'A'),
              ($2, $5, 'ECE', '2026-27', 5, 'B'),
              ($3, $6, 'IT', '2026-27', 3, 'A')`,
      [student1.id, student2.id, student3.id, `REG1-${RUN_ID}`, `REG2-${RUN_ID}`, `REG3-${RUN_ID}`]
    );
    await pool.query(
      `INSERT INTO staff_profiles (user_id, employee_id, department, designation)
       VALUES ($1, $2, 'CSE', 'Associate Professor')`,
      [staff1.id, `EMP-${RUN_ID}`]
    );

    const drvProf = await pool.query(
      `INSERT INTO driver_profiles (user_id, employee_id, license_number, license_expiry_date, employment_status, license_verification_status)
       VALUES ($1, $2, $3, '2032-12-31', 'ACTIVE', 'VERIFIED') RETURNING id`,
      [driver.id, `DRV-${RUN_ID}`, `LIC-${RUN_ID}`]
    );
    createdIds.driverProfileId = drvProf.rows[0].id;

    // Vehicle with capacity 2 to easily test capacity enforcement & concurrent last-seat race
    const vehRes = await pool.query(
      `INSERT INTO vehicles (registration_number, vehicle_name, vehicle_type, seating_capacity, status)
       VALUES ($1, 'Test Mini Bus', 'MINI_BUS', 2, 'AVAILABLE') RETURNING id`,
      [`AP39-T-${RUN_ID.slice(-6)}`]
    );
    createdIds.vehicleId = vehRes.rows[0].id;

    const routeRes = await pool.query(
      `INSERT INTO routes (route_name, route_code, starting_point, destination, status, is_active)
       VALUES ('Test Corridor', $1, 'Town Center', 'AITAM Campus', 'ACTIVE', TRUE) RETURNING id`,
      [`RT-${RUN_ID.slice(-8)}`]
    );
    createdIds.routeId = routeRes.rows[0].id;

    const stop1Res = await pool.query(
      `INSERT INTO stops (stop_name, latitude, longitude, is_active) VALUES ('Stop Alpha', 18.60, 84.20, TRUE) RETURNING id`
    );
    const stop2Res = await pool.query(
      `INSERT INTO stops (stop_name, latitude, longitude, is_active) VALUES ('Stop Beta', 18.61, 84.21, TRUE) RETURNING id`
    );
    const stop3Res = await pool.query(
      `INSERT INTO stops (stop_name, latitude, longitude, is_active) VALUES ('AITAM Gate', 18.62, 84.22, TRUE) RETURNING id`
    );
    const stop1 = stop1Res.rows[0].id;
    const stop2 = stop2Res.rows[0].id;
    const stop3 = stop3Res.rows[0].id;
    createdIds.stopIds.push(stop1, stop2, stop3);

    await pool.query(
      `INSERT INTO route_stops (route_id, stop_id, stop_sequence, pickup_enabled, dropoff_enabled, is_active)
       VALUES ($1, $2, 1, TRUE, FALSE, TRUE),
              ($1, $3, 2, TRUE, TRUE, TRUE),
              ($1, $4, 3, FALSE, TRUE, TRUE)`,
      [createdIds.routeId, stop1, stop2, stop3]
    );

    const sch1Res = await pool.query(
      `INSERT INTO schedules (schedule_name, schedule_code, route_id, vehicle_id, driver_id, departure_time, estimated_arrival_time, operating_days, effective_from, effective_until, status, is_active)
       VALUES ('Morning Express', $1, $2, $3, $4, '07:30', '08:30', ARRAY['MON','TUE','WED','THU','FRI'], '2026-01-01', '2028-12-31', 'PUBLISHED', TRUE) RETURNING id`,
      [`SC1-${RUN_ID.slice(-8)}`, createdIds.routeId, createdIds.vehicleId, createdIds.driverProfileId]
    );
    const sch2Res = await pool.query(
      `INSERT INTO schedules (schedule_name, schedule_code, route_id, vehicle_id, driver_id, departure_time, estimated_arrival_time, operating_days, effective_from, effective_until, status, is_active)
       VALUES ('Afternoon Shuttle', $1, $2, $3, $4, '13:30', '14:30', ARRAY['MON','TUE','WED','THU','FRI'], '2026-01-01', '2028-12-31', 'PUBLISHED', TRUE) RETURNING id`,
      [`SC2-${RUN_ID.slice(-8)}`, createdIds.routeId, createdIds.vehicleId, createdIds.driverProfileId]
    );
    const sch1 = sch1Res.rows[0].id;
    const sch2 = sch2Res.rows[0].id;
    createdIds.scheduleIds.push(sch1, sch2);

    const baseAppPayload = (extra = {}) => ({
      academic_period: '2026-27',
      route_id: createdIds.routeId,
      boarding_stop_id: stop1,
      dropoff_stop_id: stop3,
      schedule_id: sch1,
      transport_start_date: '2026-08-01',
      transport_end_date: '2027-05-31',
      emergency_contact_name: 'Guardian Name',
      emergency_contact_relationship: 'Parent',
      emergency_contact_phone: '+91 9876543210',
      confirmed_accuracy: true,
      submit: true,
      ...extra,
    });

    // TEST 1: Student application submission
    const s1Create = await request(server, {
      method: 'POST',
      path: '/api/transport-applications',
      token: student1.token,
      body: baseAppPayload(),
    });
    assert.strictEqual(s1Create.status, 201);
    const s1AppId = s1Create.body.data.application.id;
    assert.strictEqual(s1Create.body.data.application.status, 'SUBMITTED');
    record('TEST 1', 'Student application submission succeeds', true, s1Create.body.data.application.application_number);

    // TEST 2: Staff application submission
    const st1Create = await request(server, {
      method: 'POST',
      path: '/api/transport-applications',
      token: staff1.token,
      body: baseAppPayload({ schedule_id: sch2 }),
    });
    assert.strictEqual(st1Create.status, 201);
    const st1AppId = st1Create.body.data.application.id;
    record('TEST 2', 'Staff application submission succeeds', true);

    // TEST 3: Duplicate application prevention
    const dupRes = await request(server, {
      method: 'POST',
      path: '/api/transport-applications',
      token: student1.token,
      body: baseAppPayload(),
    });
    assert.strictEqual(dupRes.status, 409);
    record('TEST 3', 'Duplicate application for same period rejected', true);

    // TEST 4: Student/Driver isolation & Admin authorization
    const isoRes = await request(server, {
      method: 'GET',
      path: `/api/transport-applications/${s1AppId}`,
      token: student2.token,
    });
    assert.strictEqual(isoRes.status, 403);
    const drvDenied = await request(server, {
      method: 'GET',
      path: '/api/admin/transport-applications',
      token: driver.token,
    });
    assert.strictEqual(drvDenied.status, 403);
    const stuApproveDenied = await request(server, {
      method: 'POST',
      path: `/api/admin/transport-applications/${s1AppId}/approve`,
      token: student1.token,
    });
    assert.strictEqual(stuApproveDenied.status, 403);
    record('TEST 4', 'Ownership isolation & RBAC authorization enforced', true);

    // TEST 5: Admin review, rejection (requires reason), and waitlist
    const reviewRes = await request(server, {
      method: 'POST',
      path: `/api/admin/transport-applications/${s1AppId}/review`,
      token: admin.token,
    });
    assert.strictEqual(reviewRes.status, 200);
    assert.strictEqual(reviewRes.body.data.application.status, 'UNDER_REVIEW');

    const badReject = await request(server, {
      method: 'POST',
      path: `/api/admin/transport-applications/${st1AppId}/reject`,
      token: admin.token,
      body: { rejection_reason: '' },
    });
    assert.strictEqual(badReject.status, 400);

    const rejectRes = await request(server, {
      method: 'POST',
      path: `/api/admin/transport-applications/${st1AppId}/reject`,
      token: admin.token,
      body: { rejection_reason: 'Incomplete department endorsement.' },
    });
    assert.strictEqual(rejectRes.status, 200);
    assert.strictEqual(rejectRes.body.data.application.status, 'REJECTED');
    record('TEST 5', 'Admin review and rejection validation work', true);

    // TEST 6: Approve Student 1 (Seat #1 of 2) + Pass generation & verification
    const approve1 = await request(server, {
      method: 'POST',
      path: `/api/admin/transport-applications/${s1AppId}/approve`,
      token: admin.token,
      body: { admin_notes: 'Approved seat 1' },
    });
    assert.strictEqual(approve1.status, 200);
    assert.strictEqual(approve1.body.data.application.seat_number, 1);

    const s1Passes = await request(server, {
      method: 'GET',
      path: '/api/transport-passes/me',
      token: student1.token,
    });
    assert.strictEqual(s1Passes.status, 200);
    assert.strictEqual(s1Passes.body.data.passes.length, 1);
    const pass1 = s1Passes.body.data.passes[0];
    assert.ok(pass1.verification_token && pass1.qr_svg.includes('<svg'));

    const verifyValid = await request(server, {
      method: 'POST',
      path: '/api/admin/transport-passes/verify',
      token: admin.token,
      body: { token: pass1.verification_token },
    });
    assert.strictEqual(verifyValid.status, 200);
    assert.strictEqual(verifyValid.body.data.valid, true);
    assert.strictEqual(verifyValid.body.data.status, 'ACTIVE');

    const verifyInvalid = await request(server, {
      method: 'POST',
      path: '/api/admin/transport-passes/verify',
      token: admin.token,
      body: { token: 'CTMS-invalid-unknown-token' },
    });
    assert.strictEqual(verifyInvalid.body.data.valid, false);
    assert.strictEqual(verifyInvalid.body.data.status, 'INVALID');
    record('TEST 6', 'Pass generation, QR SVG, and verification succeed', true, pass1.pass_number);

    // TEST 7: Concurrent approval for the LAST available seat (Seat #2 of 2)
    const s2Create = await request(server, {
      method: 'POST',
      path: '/api/transport-applications',
      token: student2.token,
      body: baseAppPayload(),
    });
    const s3Create = await request(server, {
      method: 'POST',
      path: '/api/transport-applications',
      token: student3.token,
      body: baseAppPayload(),
    });
    const s2AppId = s2Create.body.data.application.id;
    const s3AppId = s3Create.body.data.application.id;

    const [cA, cB] = await Promise.all([
      request(server, {
        method: 'POST',
        path: `/api/admin/transport-applications/${s2AppId}/approve`,
        token: admin.token,
      }),
      request(server, {
        method: 'POST',
        path: `/api/admin/transport-applications/${s3AppId}/approve`,
        token: admin.token,
      }),
    ]);
    const statuses = [cA.status, cB.status].sort();
    assert.deepStrictEqual(statuses, [200, 409], `Expected one 200 and one 409, got ${statuses}`);
    const loserAppId = cA.status === 409 ? s2AppId : s3AppId;

    // Waitlist the rejected-by-capacity applicant
    const wlRes = await request(server, {
      method: 'POST',
      path: `/api/admin/transport-applications/${loserAppId}/waitlist`,
      token: admin.token,
      body: { waitlist_note: 'Bus full; queued for next opening.' },
    });
    assert.strictEqual(wlRes.status, 200);
    assert.strictEqual(wlRes.body.data.application.status, 'WAITLISTED');
    record('TEST 7', 'Concurrent approval race prevented & waitlisting works', true);

    // TEST 8: Pass suspension, revocation, and expired pass verification
    const suspRes = await request(server, {
      method: 'POST',
      path: `/api/admin/transport-passes/${pass1.id}/suspend`,
      token: admin.token,
      body: { reason: 'Temporary check' },
    });
    assert.strictEqual(suspRes.status, 200);
    const verifySusp = await request(server, {
      method: 'POST',
      path: '/api/admin/transport-passes/verify',
      token: admin.token,
      body: { token: pass1.verification_token },
    });
    assert.strictEqual(verifySusp.body.data.valid, false);
    assert.strictEqual(verifySusp.body.data.status, 'SUSPENDED');

    // Reactivate via passenger status update, then test Change Request approval (revokes old pass & issues new)
    await request(server, {
      method: 'PATCH',
      path: `/api/admin/passengers/${pass1.passenger_allocation_id}/status`,
      token: admin.token,
      body: { status: 'ACTIVE' },
    });

    const crRes = await request(server, {
      method: 'POST',
      path: '/api/transport-change-requests',
      token: student1.token,
      body: {
        passenger_allocation_id: pass1.passenger_allocation_id,
        requested_route_id: createdIds.routeId,
        requested_boarding_stop_id: stop2,
        requested_dropoff_stop_id: stop3,
        requested_schedule_id: sch2,
        reason: 'Switched to afternoon lab schedule',
      },
    });
    assert.strictEqual(crRes.status, 201);
    const crId = crRes.body.data.change_request.id;

    const crApprove = await request(server, {
      method: 'POST',
      path: `/api/admin/transport-change-requests/${crId}/approve`,
      token: admin.token,
      body: { admin_notes: 'Approved change' },
    });
    assert.strictEqual(crApprove.status, 200);
    assert.strictEqual(crApprove.body.data.change_request.status, 'APPROVED');

    // Old pass should now be REVOKED
    const verifyOldRevoked = await request(server, {
      method: 'POST',
      path: '/api/admin/transport-passes/verify',
      token: admin.token,
      body: { token: pass1.verification_token },
    });
    assert.strictEqual(verifyOldRevoked.body.data.valid, false);
    assert.strictEqual(verifyOldRevoked.body.data.status, 'REVOKED');
    record('TEST 8', 'Suspended/revoked verification & change request approval work', true);

    // TEST 9: Renewal workflow & expired pass detection
    const renewRes = await request(server, {
      method: 'POST',
      path: `/api/transport-applications/${s1AppId}/renew`,
      token: student1.token,
      body: baseAppPayload({
        academic_period: '2027-28',
        schedule_id: sch2,
        transport_start_date: '2027-06-01',
        transport_end_date: '2028-05-31',
      }),
    });
    assert.strictEqual(renewRes.status, 201);
    assert.strictEqual(renewRes.body.data.application.application_type, 'RENEWAL');

    // Test expired pass detection
    const s1NewPasses = await request(server, {
      method: 'GET',
      path: '/api/transport-passes/me',
      token: student1.token,
    });
    const activeNewPass = s1NewPasses.body.data.passes.find((p) => p.status === 'ACTIVE');
    assert.ok(activeNewPass);
    await pool.query(
      `UPDATE transport_passes SET valid_from = '2025-01-01', valid_until = '2025-12-31' WHERE id = $1`,
      [activeNewPass.id]
    );
    const verifyExp = await request(server, {
      method: 'POST',
      path: '/api/admin/transport-passes/verify',
      token: admin.token,
      body: { token: activeNewPass.verification_token },
    });
    assert.strictEqual(verifyExp.body.data.valid, false);
    assert.strictEqual(verifyExp.body.data.status, 'EXPIRED');
    record('TEST 9', 'Transport renewal and expired pass detection work', true);

    // TEST 10: Notifications & Dashboard summaries
    const notifsRes = await request(server, {
      method: 'GET',
      path: '/api/notifications/me',
      token: student1.token,
    });
    assert.strictEqual(notifsRes.status, 200);
    assert.ok(notifsRes.body.data.items.length >= 4, 'Expected persisted notifications for student 1');

    const adminDash = await request(server, {
      method: 'GET',
      path: '/api/transport/dashboard-summary',
      token: admin.token,
    });
    assert.strictEqual(adminDash.status, 200);
    assert.ok(adminDash.body.data.total_applications >= 4);
    record('TEST 10', 'Notifications & role dashboard summaries integrated', true);
  } catch (err) {
    record('SUITE', 'Integration test failed', false, err.message);
    process.exitCode = 1;
  } finally {
    // Cleanup isolated fixtures safely
    try {
      if (createdIds.users.length) {
        await pool.query(`DELETE FROM notifications WHERE user_id = ANY($1::uuid[])`, [createdIds.users]);
        await pool.query(`DELETE FROM audit_logs WHERE user_id = ANY($1::uuid[])`, [createdIds.users]);
        await pool.query(`DELETE FROM transport_change_requests WHERE user_id = ANY($1::uuid[])`, [createdIds.users]);
        await pool.query(`DELETE FROM transport_passes WHERE user_id = ANY($1::uuid[])`, [createdIds.users]);
        await pool.query(
          `UPDATE transport_applications
           SET renewed_from_allocation_id = NULL, renewed_from_application_id = NULL
           WHERE user_id = ANY($1::uuid[])`,
          [createdIds.users]
        );
        await pool.query(`DELETE FROM passenger_allocations WHERE user_id = ANY($1::uuid[])`, [createdIds.users]);
        await pool.query(`DELETE FROM transport_applications WHERE user_id = ANY($1::uuid[])`, [createdIds.users]);
      }
      if (createdIds.scheduleIds.length) {
        await pool.query(`DELETE FROM schedules WHERE id = ANY($1::uuid[])`, [createdIds.scheduleIds]);
      }
      if (createdIds.routeId) {
        await pool.query(`DELETE FROM route_stops WHERE route_id = $1`, [createdIds.routeId]);
        await pool.query(`DELETE FROM routes WHERE id = $1`, [createdIds.routeId]);
      }
      if (createdIds.stopIds.length) {
        await pool.query(`DELETE FROM stops WHERE id = ANY($1::uuid[])`, [createdIds.stopIds]);
      }
      if (createdIds.vehicleId) {
        await pool.query(`DELETE FROM vehicles WHERE id = $1`, [createdIds.vehicleId]);
      }
      if (createdIds.driverProfileId) {
        await pool.query(`DELETE FROM driver_profiles WHERE id = $1`, [createdIds.driverProfileId]);
      }
      if (createdIds.users.length) {
        await pool.query(`DELETE FROM student_profiles WHERE user_id = ANY($1::uuid[])`, [createdIds.users]);
        await pool.query(`DELETE FROM staff_profiles WHERE user_id = ANY($1::uuid[])`, [createdIds.users]);
        await pool.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [createdIds.users]);
      }
    } catch (cleanupErr) {
      console.error('Cleanup error:', cleanupErr.message);
    }

    server.close();
    await closeDatabasePool();
  }

  const passed = results.filter((r) => r.passed).length;
  console.log(`\nSummary: ${passed}/${results.length} transport integration test groups passed.`);
}

runTests();
