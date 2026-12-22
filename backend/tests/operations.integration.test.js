/**
 * Integration test suite for Prompt 11:
 * Notifications, Passenger Attendance & Transport Operations Module.
 *
 * All test users, routes, trips, passes, and attendance rows are isolated by RUN_ID
 * and cleaned up in the finally block.
 * Run: npm run operations:verify
 */
const assert = require('assert');
const crypto = require('crypto');
const http = require('http');

const app = require('../src/app');
const { pool, closeDatabasePool } = require('../src/config/database');
const attendanceService = require('../src/services/attendanceService');
const { hashPassword } = require('../src/utils/passwordUtils');
const { signAccessToken } = require('../src/utils/tokenUtils');
const {
  generatePassVerificationToken,
  hashPassToken,
  encryptPassToken,
} = require('../src/utils/passTokenUtils');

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
  const server = app.listen(0);
  const created = {
    users: [],
    routeId: null,
    stopIds: [],
    vehicleId: null,
    driverProfileIds: [],
    scheduleId: null,
    tripIds: [],
    appIds: [],
    announcementIds: [],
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

    const admin = await createUser('ADMIN', 'Ops Admin', 'oadm');
    const driver1 = await createUser('DRIVER', 'Ops Driver 1', 'odrv1');
    const driver2 = await createUser('DRIVER', 'Ops Driver 2', 'odrv2');
    const student1 = await createUser('STUDENT', 'Ops Student 1', 'ostu1');
    const student2 = await createUser('STUDENT', 'Ops Student 2', 'ostu2');
    const staff1 = await createUser('STAFF', 'Ops Staff 1', 'ostf1');

    await pool.query(
      `INSERT INTO student_profiles (user_id, student_registration_number, department, academic_year, semester, section)
       VALUES ($1, $3, 'CSE', '2026-27', 6, 'A'), ($2, $4, 'ECE', '2026-27', 4, 'B')`,
      [student1.id, student2.id, `OREG1-${RUN_ID}`, `OREG2-${RUN_ID}`]
    );
    await pool.query(
      `INSERT INTO staff_profiles (user_id, employee_id, department, designation)
       VALUES ($1, $2, 'CSE', 'Lecturer')`,
      [staff1.id, `OEMP-${RUN_ID}`]
    );

    const dp1 = (
      await pool.query(
        `INSERT INTO driver_profiles (user_id, employee_id, license_number, license_expiry_date, employment_status, license_verification_status)
         VALUES ($1, $2, $3, '2032-12-31', 'ACTIVE', 'VERIFIED') RETURNING id`,
        [driver1.id, `ODRV1-${RUN_ID}`, `OLIC1-${RUN_ID}`]
      )
    ).rows[0].id;
    const dp2 = (
      await pool.query(
        `INSERT INTO driver_profiles (user_id, employee_id, license_number, license_expiry_date, employment_status, license_verification_status)
         VALUES ($1, $2, $3, '2032-12-31', 'ACTIVE', 'VERIFIED') RETURNING id`,
        [driver2.id, `ODRV2-${RUN_ID}`, `OLIC2-${RUN_ID}`]
      )
    ).rows[0].id;
    created.driverProfileIds.push(dp1, dp2);

    const vehId = (
      await pool.query(
        `INSERT INTO vehicles (registration_number, vehicle_name, vehicle_type, seating_capacity, status)
         VALUES ($1, 'Ops Bus', 'BUS', 45, 'AVAILABLE') RETURNING id`,
        [`AP39-OP-${RUN_ID.slice(-5)}`]
      )
    ).rows[0].id;
    created.vehicleId = vehId;

    const routeId = (
      await pool.query(
        `INSERT INTO routes (route_name, route_code, starting_point, destination, status, is_active)
         VALUES ('Ops Route', $1, 'Stop 1', 'AITAM', 'ACTIVE', TRUE) RETURNING id`,
        [`ORT-${RUN_ID.slice(-6)}`]
      )
    ).rows[0].id;
    created.routeId = routeId;

    const s1 = (await pool.query(`INSERT INTO stops (stop_name, latitude, longitude, is_active) VALUES ('Stop One', 18.6200, 84.2400, TRUE) RETURNING id`)).rows[0].id;
    const s2 = (await pool.query(`INSERT INTO stops (stop_name, latitude, longitude, is_active) VALUES ('Stop Two', 18.5900, 84.2100, TRUE) RETURNING id`)).rows[0].id;
    const s3 = (await pool.query(`INSERT INTO stops (stop_name, latitude, longitude, is_active) VALUES ('AITAM Campus', 18.5672, 84.1951, TRUE) RETURNING id`)).rows[0].id;
    created.stopIds.push(s1, s2, s3);

    await pool.query(
      `INSERT INTO route_stops (route_id, stop_id, stop_sequence, pickup_enabled, dropoff_enabled, is_active)
       VALUES ($1, $2, 1, TRUE, FALSE, TRUE), ($1, $3, 2, TRUE, TRUE, TRUE), ($1, $4, 3, FALSE, TRUE, TRUE)`,
      [routeId, s1, s2, s3]
    );

    const schId = (
      await pool.query(
        `INSERT INTO schedules (schedule_name, schedule_code, route_id, vehicle_id, driver_id, departure_time, estimated_arrival_time, operating_days, effective_from, effective_until, status, is_active)
         VALUES ('Ops Schedule', $1, $2, $3, $4, '07:30', '08:30', ARRAY['MON','TUE','WED','THU','FRI','SAT','SUN'], '2026-01-01', '2028-12-31', 'PUBLISHED', TRUE) RETURNING id`,
        [`OSC-${RUN_ID.slice(-6)}`, routeId, vehId, dp1]
      )
    ).rows[0].id;
    created.scheduleId = schId;

    const tripId = (
      await pool.query(
        `INSERT INTO trips (schedule_id, route_id, vehicle_id, driver_id, trip_date, scheduled_start_time, scheduled_end_time, trip_status)
         VALUES ($1, $2, $3, $4, CURRENT_DATE, '07:30', '08:30', 'IN_PROGRESS') RETURNING id`,
        [schId, routeId, vehId, dp1]
      )
    ).rows[0].id;
    created.tripIds.push(tripId);

    const makeAllocationAndPass = async (user, roleType, stopId, idx, passStatus = 'ACTIVE') => {
      const appId = (
        await pool.query(
          `INSERT INTO transport_applications (
            application_number, user_id, applicant_type, academic_period, route_id, boarding_stop_id, dropoff_stop_id,
            schedule_id, transport_start_date, transport_end_date, emergency_contact_name, emergency_contact_relationship, emergency_contact_phone,
            confirmed_accuracy, status
          ) VALUES ($1, $2, $3, '2026-27', $4, $5, $6, $7, CURRENT_DATE - INTERVAL '1 day', CURRENT_DATE + INTERVAL '30 days', 'Guardian', 'Parent', '+91 9000000001', TRUE, 'APPROVED') RETURNING id`,
          [`OAPP-${RUN_ID}-${idx}`, user.id, roleType, routeId, stopId, s3, schId]
        )
      ).rows[0].id;
      created.appIds.push(appId);

      const allocId = (
        await pool.query(
          `INSERT INTO passenger_allocations (
            passenger_code, application_id, user_id, applicant_type, academic_period,
            schedule_id, route_id, boarding_stop_id, dropoff_stop_id, seat_number,
            allocation_status, transport_start_date, transport_end_date, allocated_by
          ) VALUES ($1, $2, $3, $4, '2026-27', $5, $6, $7, $8, $9, 'ACTIVE', CURRENT_DATE - INTERVAL '1 day', CURRENT_DATE + INTERVAL '30 days', $10) RETURNING id`,
          [`OPAX-${RUN_ID}-${idx}`, appId, user.id, roleType, schId, routeId, stopId, s3, idx + 1, admin.id]
        )
      ).rows[0].id;

      const rawTok = generatePassVerificationToken();
      await pool.query(
        `INSERT INTO transport_passes (
          pass_number, passenger_allocation_id, user_id, verification_token_hash, verification_token_encrypted,
          valid_from, valid_until, status, issued_by
        ) VALUES ($1, $2, $3, $4, $5, CURRENT_DATE - INTERVAL '1 day', CURRENT_DATE + INTERVAL '30 days', $6, $7)`,
        [`OTP-${RUN_ID}-${idx}`, allocId, user.id, hashPassToken(rawTok), encryptPassToken(rawTok), passStatus, admin.id]
      );
      return { allocId, rawTok };
    };

    const pax1 = await makeAllocationAndPass(student1, 'STUDENT', s1, 1, 'ACTIVE');
    const pax2 = await makeAllocationAndPass(student2, 'STUDENT', s1, 2, 'REVOKED');
    const paxStaff = await makeAllocationAndPass(staff1, 'STAFF', s2, 3, 'ACTIVE');

    // TEST 1: Notification preferences & mandatory lock + Device token registration
    const prefsGet = await request(server, {
      method: 'GET',
      path: '/api/notifications/preferences',
      token: student1.token,
    });
    assert.strictEqual(prefsGet.status, 200);

    const disableMandatory = await request(server, {
      method: 'PUT',
      path: '/api/notifications/preferences',
      token: student1.token,
      body: { preferences: [{ category: 'SCHEDULE_CANCELLED', enabled: false }] },
    });
    assert.strictEqual(disableMandatory.status, 400);

    const disableOptional = await request(server, {
      method: 'PUT',
      path: '/api/notifications/preferences',
      token: student1.token,
      body: { preferences: [{ category: 'BUS_APPROACHING', enabled: false }] },
    });
    assert.strictEqual(disableOptional.status, 200);

    const devTok = await request(server, {
      method: 'POST',
      path: '/api/notifications/device-tokens',
      token: student1.token,
      body: { device_token: `fcm-test-${RUN_ID}`, platform: 'WEB' },
    });
    assert.strictEqual(devTok.status, 200);
    record('TEST 1', 'Notification preferences, mandatory lock & device token registration work', true);

    // TEST 2: Admin announcement creation & publication
    const annCreate = await request(server, {
      method: 'POST',
      path: '/api/admin/announcements',
      token: admin.token,
      body: {
        title: `Test Announcement ${RUN_ID}`,
        message: 'Buses depart 10 minutes early tomorrow.',
        target_roles: ['STUDENT', 'STAFF'],
        target_route_id: routeId,
      },
    });
    assert.strictEqual(annCreate.status, 201);
    const annId = annCreate.body.data.announcement.id;
    created.announcementIds.push(annId);

    const annPub = await request(server, {
      method: 'POST',
      path: `/api/admin/announcements/${annId}/publish`,
      token: admin.token,
    });
    assert.strictEqual(annPub.status, 200);
    assert.strictEqual(annPub.body.data.announcement.recipient_count, 3);

    const stuNotifs = await request(server, {
      method: 'GET',
      path: '/api/notifications',
      token: student1.token,
    });
    assert.strictEqual(stuNotifs.status, 200);
    assert.ok(stuNotifs.body.data.items.some((n) => n.reference_id === annId));
    record('TEST 2', 'Announcement publication delivers deduplicated in-app notifications', true);

    // TEST 3: Driver roster authorization, QR pass scanning, duplicate prevention, revoked pass rejection
    const drv2Denied = await request(server, {
      method: 'GET',
      path: `/api/driver/trips/${tripId}/attendance`,
      token: driver2.token,
    });
    assert.strictEqual(drv2Denied.status, 403);

    const scanValid = await request(server, {
      method: 'POST',
      path: `/api/driver/trips/${tripId}/attendance/scan`,
      token: driver1.token,
      body: { token: pax1.rawTok },
    });
    assert.strictEqual(scanValid.status, 200);
    assert.strictEqual(scanValid.body.data.result, 'BOARDED_SUCCESS');

    const scanDup = await request(server, {
      method: 'POST',
      path: `/api/driver/trips/${tripId}/attendance/scan`,
      token: driver1.token,
      body: { token: pax1.rawTok },
    });
    assert.strictEqual(scanDup.body.data.result, 'ALREADY_BOARDED');

    const scanRevoked = await request(server, {
      method: 'POST',
      path: `/api/driver/trips/${tripId}/attendance/scan`,
      token: driver1.token,
      body: { token: pax2.rawTok },
    });
    assert.strictEqual(scanRevoked.body.data.valid, false);
    assert.strictEqual(scanRevoked.body.data.result, 'REVOKED_PASS');

    const scanInvalid = await request(server, {
      method: 'POST',
      path: `/api/driver/trips/${tripId}/attendance/scan`,
      token: driver1.token,
      body: { token: 'CTMS-not-a-valid-pass' },
    });
    assert.strictEqual(scanInvalid.body.data.result, 'INVALID_QR');
    record('TEST 3', 'QR pass scan boarding, duplicate guard & invalid/revoked rejection work', true);

    // TEST 4: Manual boarding, drop-off, duplicate boarding error, and audited correction
    const dupManual = await request(server, {
      method: 'POST',
      path: `/api/driver/trips/${tripId}/attendance`,
      token: driver1.token,
      body: { passenger_allocation_id: pax1.allocId, attendance_status: 'BOARDED' },
    });
    assert.strictEqual(dupManual.status, 409);

    const dropRes = await request(server, {
      method: 'POST',
      path: `/api/driver/trips/${tripId}/attendance`,
      token: driver1.token,
      body: { passenger_allocation_id: pax1.allocId, attendance_status: 'DROPPED_OFF' },
    });
    assert.strictEqual(dropRes.status, 200);
    const attId1 = dropRes.body.data.attendance.id;

    const badCorrect = await request(server, {
      method: 'PATCH',
      path: `/api/driver/trips/${tripId}/attendance/${attId1}`,
      token: driver1.token,
      body: { attendance_status: 'BOARDED', reason: '' },
    });
    assert.strictEqual(badCorrect.status, 400);

    const okCorrect = await request(server, {
      method: 'PATCH',
      path: `/api/driver/trips/${tripId}/attendance/${attId1}`,
      token: driver1.token,
      body: { attendance_status: 'BOARDED', reason: 'Passenger re-boarded after stop check' },
    });
    assert.strictEqual(okCorrect.status, 200);
    const auditCheck = await pool.query(`SELECT COUNT(*)::INTEGER AS c FROM attendance_audit_logs WHERE attendance_id = $1`, [attId1]);
    assert.ok(auditCheck.rows[0].c >= 3);
    record('TEST 4', 'Boarding/drop-off transitions and audited corrections work', true);

    // TEST 5: Missed pickup detection (no false alert without GPS; detects after GPS passes stop 1)
    const noGpsAlerts = await attendanceService.detectMissedPickups({ tripId });
    assert.strictEqual(noGpsAlerts.length, 0, 'Must not classify missed pickups when GPS is absent');

    // Mock GPS at Stop 3 (AITAM Campus) so bus has passed Stop 1 (pax2) and Stop 2 (paxStaff)
    await pool.query(
      `INSERT INTO vehicle_current_locations (vehicle_id, trip_id, driver_id, latitude, longitude, device_timestamp, received_at, tracking_status)
       VALUES ($1, $2, $3, 18.5672, 84.1951, NOW(), NOW(), 'ACTIVE')
       ON CONFLICT (vehicle_id) DO UPDATE SET trip_id = EXCLUDED.trip_id, latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude, tracking_status = 'ACTIVE'`,
      [vehId, tripId, dp1]
    );
    const missedAlerts = await attendanceService.detectMissedPickups({ tripId });
    assert.ok(missedAlerts.length >= 2, 'Expected missed pickup alerts for unboarded passengers');
    record('TEST 5', 'Missed pickup detection avoids false alerts & detects passed stops', true);

    // TEST 6: Operational issue & delay reporting + Admin resolution + Student/Staff isolation & Reports
    const issueRes = await request(server, {
      method: 'POST',
      path: `/api/driver/trips/${tripId}/issues`,
      token: driver1.token,
      body: {
        issue_type: 'TRAFFIC_DELAY',
        severity: 'HIGH',
        delay_minutes: 20,
        description: 'Highway junction congestion near Tekkali.',
      },
    });
    assert.strictEqual(issueRes.status, 201);
    const issueId = issueRes.body.data.issue.id;

    const resolveRes = await request(server, {
      method: 'PATCH',
      path: `/api/admin/operational-issues/${issueId}/status`,
      token: admin.token,
      body: { status: 'RESOLVED', admin_notes: 'Alternate shuttle dispatched' },
    });
    assert.strictEqual(resolveRes.status, 200);
    assert.strictEqual(resolveRes.body.data.issue.status, 'RESOLVED');

    const stuAtt = await request(server, {
      method: 'GET',
      path: '/api/student/attendance/me',
      token: student1.token,
    });
    assert.strictEqual(stuAtt.status, 200);
    assert.ok(stuAtt.body.data.items.every((r) => r.passenger_user_id === student1.id));

    const stuReportDenied = await request(server, {
      method: 'GET',
      path: '/api/admin/attendance/reports?report_type=daily',
      token: student1.token,
    });
    assert.strictEqual(stuReportDenied.status, 403);

    const adminReport = await request(server, {
      method: 'GET',
      path: '/api/admin/attendance/reports?report_type=missed_pickups',
      token: admin.token,
    });
    assert.strictEqual(adminReport.status, 200);
    assert.ok(adminReport.body.data.rows.length >= 2);
    record('TEST 6', 'Operational issue reporting, isolation & attendance reports work', true);
  } catch (err) {
    record('SUITE', 'Unexpected failure', false, err.message);
    process.exitCode = 1;
  } finally {
    try {
      if (created.tripIds.length) {
        await pool.query(`DELETE FROM operational_issues WHERE trip_id = ANY($1::uuid[])`, [created.tripIds]);
        await pool.query(`DELETE FROM trip_attendance WHERE trip_id = ANY($1::uuid[])`, [created.tripIds]);
        await pool.query(`DELETE FROM vehicle_current_locations WHERE trip_id = ANY($1::uuid[])`, [created.tripIds]);
        await pool.query(`DELETE FROM trips WHERE id = ANY($1::uuid[])`, [created.tripIds]);
      }
      if (created.announcementIds.length) {
        await pool.query(`DELETE FROM announcements WHERE id = ANY($1::uuid[])`, [created.announcementIds]);
      }
      if (created.users.length) {
        await pool.query(`DELETE FROM notification_outbox WHERE user_id = ANY($1::uuid[])`, [created.users]);
        await pool.query(`DELETE FROM notifications WHERE user_id = ANY($1::uuid[])`, [created.users]);
        await pool.query(`DELETE FROM notification_preferences WHERE user_id = ANY($1::uuid[])`, [created.users]);
        await pool.query(`DELETE FROM device_tokens WHERE user_id = ANY($1::uuid[])`, [created.users]);
        await pool.query(`DELETE FROM audit_logs WHERE user_id = ANY($1::uuid[])`, [created.users]);
        await pool.query(`DELETE FROM transport_passes WHERE user_id = ANY($1::uuid[])`, [created.users]);
        await pool.query(`DELETE FROM passenger_allocations WHERE user_id = ANY($1::uuid[])`, [created.users]);
        await pool.query(`DELETE FROM transport_applications WHERE user_id = ANY($1::uuid[])`, [created.users]);
      }
      if (created.scheduleId) await pool.query(`DELETE FROM schedules WHERE id = $1`, [created.scheduleId]);
      if (created.routeId) {
        await pool.query(`DELETE FROM route_stops WHERE route_id = $1`, [created.routeId]);
        await pool.query(`DELETE FROM routes WHERE id = $1`, [created.routeId]);
      }
      if (created.stopIds.length) await pool.query(`DELETE FROM stops WHERE id = ANY($1::uuid[])`, [created.stopIds]);
      if (created.vehicleId) await pool.query(`DELETE FROM vehicles WHERE id = $1`, [created.vehicleId]);
      if (created.driverProfileIds.length) await pool.query(`DELETE FROM driver_profiles WHERE id = ANY($1::uuid[])`, [created.driverProfileIds]);
      if (created.users.length) {
        await pool.query(`DELETE FROM student_profiles WHERE user_id = ANY($1::uuid[])`, [created.users]);
        await pool.query(`DELETE FROM staff_profiles WHERE user_id = ANY($1::uuid[])`, [created.users]);
        await pool.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [created.users]);
      }
    } catch (cleanupErr) {
      console.error('Cleanup error:', cleanupErr.message);
    }
    server.close();
    await closeDatabasePool();
  }

  const passed = results.filter((r) => r.passed).length;
  console.log(`\nSummary: ${passed}/${results.length} operations integration test groups passed.`);
}

runTests();
