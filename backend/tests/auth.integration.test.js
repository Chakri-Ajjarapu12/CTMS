/**
 * End-to-end authentication & RBAC integration test suite (Prompt 3).
 *
 * Uses isolated test accounts tagged with a unique run ID and removes all
 * created records in a finally block. Run against your configured test DB:
 *   npm run auth:verify
 *
 * Safety: Only deletes rows whose emails match this script's unique run ID.
 */
const assert = require('assert');
const crypto = require('crypto');
const http = require('http');
const jwt = require('jsonwebtoken');

const env = require('../src/config/env');
const app = require('../src/app');
const { pool, closeDatabasePool } = require('../src/config/database');
const { hashToken } = require('../src/utils/tokenUtils');

const RUN_ID = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const TEST_PASSWORD = 'Ctms@TestPassword2026!';
const NEW_PASSWORD = 'Ctms@NewPassword2026!';
const STUDENT_EMAIL = `student.${RUN_ID}@ctms-test.local`;
const STAFF_EMAIL = `staff.${RUN_ID}@ctms-test.local`;
const ADMIN_BLOCKED_EMAIL = `admin.${RUN_ID}@ctms-test.local`;
const DRIVER_BLOCKED_EMAIL = `driver.${RUN_ID}@ctms-test.local`;

const createdEmails = [STUDENT_EMAIL, STAFF_EMAIL];
const results = [];

function record(id, label, passed, detail = '') {
  results.push({ id, label, passed, detail });
  console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id}: ${label}${detail ? ` — ${detail}` : ''}`);
}

function request(server, { method, path, body, headers = {} }) {
  return new Promise((resolve, reject) => {
    const address = server.address();
    const payload = body !== undefined ? JSON.stringify(body) : null;

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: address.port,
        path,
        method,
        headers: {
          ...(payload
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload),
              }
            : {}),
          ...headers,
        },
      },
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
            json = null;
          }
          resolve({ status: res.statusCode, headers: res.headers, body: json });
        });
      }
    );

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function extractRefreshCookie(headers) {
  const setCookies = headers['set-cookie'] || [];
  const match = setCookies.find((c) => c.startsWith(`${env.auth.cookieName}=`));
  return match ? match.split(';')[0] : null;
}

async function cleanupTestUsers() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const userRes = await client.query('SELECT id FROM users WHERE LOWER(email) = ANY($1::text[])', [
      createdEmails.map((e) => e.toLowerCase()),
    ]);
    const userIds = userRes.rows.map((r) => r.id);

    if (userIds.length > 0) {
      await client.query('DELETE FROM refresh_tokens WHERE user_id = ANY($1::uuid[])', [userIds]);
      await client.query('DELETE FROM password_reset_tokens WHERE user_id = ANY($1::uuid[])', [userIds]);
      await client.query('DELETE FROM email_verification_tokens WHERE user_id = ANY($1::uuid[])', [userIds]);
      await client.query('DELETE FROM student_profiles WHERE user_id = ANY($1::uuid[])', [userIds]);
      await client.query('DELETE FROM staff_profiles WHERE user_id = ANY($1::uuid[])', [userIds]);
      await client.query('DELETE FROM driver_profiles WHERE user_id = ANY($1::uuid[])', [userIds]);
      await client.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Cleanup failed:', error.message);
  } finally {
    client.release();
  }
}

async function runTests() {
  const server = app.listen(0);

  try {
    // TEST 1: Student registration succeeds
    const studentReg = await request(server, {
      method: 'POST',
      path: '/api/auth/register',
      body: {
        role: 'STUDENT',
        full_name: 'Test Student',
        email: STUDENT_EMAIL,
        phone: '+91 9876543210',
        password: TEST_PASSWORD,
        confirm_password: TEST_PASSWORD,
        student_registration_number: `ST-${RUN_ID}`,
        department: 'CSE',
        academic_year: '2026-27',
        semester: 6,
        section: 'A',
        accept_terms: true,
      },
    });
    assert.strictEqual(studentReg.status, 201, `Expected 201, got ${studentReg.status}`);
    assert.strictEqual(studentReg.body?.data?.user?.role, 'STUDENT');
    assert.strictEqual(studentReg.body?.data?.user?.password_hash, undefined);
    const studentUserId = studentReg.body.data.user.id;
    record('TEST 1', 'Student registration succeeds', true, `user_id=${studentUserId}`);

    // TEST 2: Staff registration succeeds
    const staffReg = await request(server, {
      method: 'POST',
      path: '/api/auth/register',
      body: {
        role: 'STAFF',
        full_name: 'Test Staff',
        email: STAFF_EMAIL,
        phone: '+91 9876543211',
        password: TEST_PASSWORD,
        confirm_password: TEST_PASSWORD,
        employee_id: `EMP-${RUN_ID}`,
        department: 'ECE',
        designation: 'Assistant Professor',
        accept_terms: true,
      },
    });
    assert.strictEqual(staffReg.status, 201, `Expected 201, got ${staffReg.status}`);
    assert.strictEqual(staffReg.body?.data?.user?.role, 'STAFF');
    record('TEST 2', 'Staff registration succeeds', true);

    // TEST 3: Public ADMIN registration rejected
    const adminReg = await request(server, {
      method: 'POST',
      path: '/api/auth/register',
      body: {
        role: 'ADMIN',
        full_name: 'Blocked Admin',
        email: ADMIN_BLOCKED_EMAIL,
        phone: '+91 9876543212',
        password: TEST_PASSWORD,
        confirm_password: TEST_PASSWORD,
        department: 'ADMIN',
        accept_terms: true,
      },
    });
    assert.strictEqual(adminReg.status, 403, `Expected 403, got ${adminReg.status}`);
    record('TEST 3', 'Public Admin registration rejected', true, `HTTP ${adminReg.status}`);

    // TEST 4: Public DRIVER registration rejected
    const driverReg = await request(server, {
      method: 'POST',
      path: '/api/auth/register',
      body: {
        role: 'DRIVER',
        full_name: 'Blocked Driver',
        email: DRIVER_BLOCKED_EMAIL,
        phone: '+91 9876543213',
        password: TEST_PASSWORD,
        confirm_password: TEST_PASSWORD,
        department: 'TRANSPORT',
        accept_terms: true,
      },
    });
    assert.strictEqual(driverReg.status, 403, `Expected 403, got ${driverReg.status}`);
    record('TEST 4', 'Public Driver registration rejected', true, `HTTP ${driverReg.status}`);

    // TEST 5: Duplicate email rejected safely (409 generic)
    const dupReg = await request(server, {
      method: 'POST',
      path: '/api/auth/register',
      body: {
        role: 'STUDENT',
        full_name: 'Dup Student',
        email: STUDENT_EMAIL.toUpperCase(),
        phone: '+91 9876543214',
        password: TEST_PASSWORD,
        confirm_password: TEST_PASSWORD,
        student_registration_number: `ST-DUP-${RUN_ID}`,
        department: 'CSE',
        academic_year: '2026-27',
        semester: 6,
        section: 'A',
        accept_terms: true,
      },
    });
    assert.strictEqual(dupReg.status, 409, `Expected 409, got ${dupReg.status}`);
    record('TEST 5', 'Duplicate email rejected safely', true, `HTTP ${dupReg.status}`);

    // TEST 6: Password stored as bcrypt hash
    const hashRes = await pool.query('SELECT password_hash FROM users WHERE id = $1', [
      studentUserId,
    ]);
    const storedHash = hashRes.rows[0].password_hash;
    assert.ok(storedHash.startsWith('$2'), 'Expected bcrypt hash prefix ($2)');
    assert.notStrictEqual(storedHash, TEST_PASSWORD);
    record('TEST 6', 'Password stored as bcrypt hash', true);

    // TEST 16 (before login so verification works even when REQUIRE_EMAIL_VERIFICATION=true)
    const rawVerifyToken = `verify_${crypto.randomBytes(32).toString('base64url')}`;
    await pool.query(
      `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '1 hour')`,
      [studentUserId, hashToken(rawVerifyToken)]
    );
    const verifyRes = await request(server, {
      method: 'POST',
      path: '/api/auth/verify-email',
      body: { token: rawVerifyToken },
    });
    assert.strictEqual(verifyRes.status, 200);
    const verifyReuseRes = await request(server, {
      method: 'POST',
      path: '/api/auth/verify-email',
      body: { token: rawVerifyToken },
    });
    assert.strictEqual(verifyReuseRes.status, 400);
    record('TEST 16', 'Email verification token activates account & blocks reuse', true);

    // TEST 7: Valid login succeeds
    const loginRes = await request(server, {
      method: 'POST',
      path: '/api/auth/login',
      body: { email: STUDENT_EMAIL, password: TEST_PASSWORD, remember_me: true },
    });
    assert.strictEqual(loginRes.status, 200, `Expected 200, got ${loginRes.status}`);
    const accessToken = loginRes.body?.data?.access_token;
    const cookie1 = extractRefreshCookie(loginRes.headers);
    assert.ok(accessToken, 'Expected access_token in login response');
    assert.ok(cookie1, 'Expected HttpOnly refresh cookie');
    record('TEST 7', 'Valid login succeeds with JWT & HttpOnly refresh cookie', true);

    // TEST 8: Invalid password rejected
    const badLogin = await request(server, {
      method: 'POST',
      path: '/api/auth/login',
      body: { email: STUDENT_EMAIL, password: 'WrongPassword!123' },
    });
    assert.strictEqual(badLogin.status, 401);
    record('TEST 8', 'Invalid password rejected', true, `HTTP ${badLogin.status}`);

    // TEST 9: Access token authenticates GET /api/auth/me
    const meRes = await request(server, {
      method: 'GET',
      path: '/api/auth/me',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    assert.strictEqual(meRes.status, 200);
    assert.strictEqual(meRes.body?.data?.user?.email, STUDENT_EMAIL.toLowerCase());
    assert.strictEqual(meRes.body?.data?.user?.password_hash, undefined);
    record('TEST 9', 'Access token authenticates GET /api/auth/me', true);

    // TEST 10: Expired access token rejected
    const expiredJwt = jwt.sign(
      { sub: studentUserId, role: 'STUDENT', jti: crypto.randomUUID() },
      env.auth.jwtAccessSecret,
      { algorithm: 'HS256', expiresIn: '-10s', issuer: 'ctms-api', audience: 'ctms-clients' }
    );
    const expiredRes = await request(server, {
      method: 'GET',
      path: '/api/auth/me',
      headers: { Authorization: `Bearer ${expiredJwt}` },
    });
    assert.strictEqual(expiredRes.status, 401);
    record('TEST 10', 'Expired access token rejected', true, `HTTP ${expiredRes.status}`);

    // TEST 11: Refresh token rotation works
    const refreshRes = await request(server, {
      method: 'POST',
      path: '/api/auth/refresh',
      headers: { Cookie: cookie1 },
    });
    assert.strictEqual(refreshRes.status, 200);
    const cookie2 = extractRefreshCookie(refreshRes.headers);
    const rotatedAccessToken = refreshRes.body?.data?.access_token;
    assert.ok(cookie2 && cookie2 !== cookie1, 'Expected rotated refresh cookie');
    assert.ok(rotatedAccessToken, 'Expected fresh access token');
    record('TEST 11', 'Refresh token rotation succeeds', true);

    // TEST 12: Revoked refresh token cannot be reused (and revokes family)
    const reuseRes = await request(server, {
      method: 'POST',
      path: '/api/auth/refresh',
      headers: { Cookie: cookie1 },
    });
    assert.strictEqual(reuseRes.status, 401);
    const siblingRes = await request(server, {
      method: 'POST',
      path: '/api/auth/refresh',
      headers: { Cookie: cookie2 },
    });
    assert.strictEqual(siblingRes.status, 401);
    record('TEST 12', 'Revoked refresh token reuse rejected & family revoked', true);

    // TEST 13: Logout revokes session
    const loginForLogout = await request(server, {
      method: 'POST',
      path: '/api/auth/login',
      body: { email: STUDENT_EMAIL, password: TEST_PASSWORD },
    });
    const logoutCookie = extractRefreshCookie(loginForLogout.headers);
    const logoutRes = await request(server, {
      method: 'POST',
      path: '/api/auth/logout',
      headers: { Cookie: logoutCookie },
    });
    assert.strictEqual(logoutRes.status, 200);
    const postLogoutRefresh = await request(server, {
      method: 'POST',
      path: '/api/auth/refresh',
      headers: { Cookie: logoutCookie },
    });
    assert.strictEqual(postLogoutRefresh.status, 401);
    record('TEST 13', 'Logout revokes refresh session', true);

    // TEST 14: Role-based middleware blocks unauthorized access
    const adminCheckRes = await request(server, {
      method: 'GET',
      path: '/api/auth/roles/admin-check',
      headers: { Authorization: `Bearer ${rotatedAccessToken}` },
    });
    const studentCheckRes = await request(server, {
      method: 'GET',
      path: '/api/auth/roles/student-check',
      headers: { Authorization: `Bearer ${rotatedAccessToken}` },
    });
    assert.strictEqual(adminCheckRes.status, 403);
    assert.strictEqual(studentCheckRes.status, 200);
    record('TEST 14', 'Role middleware enforces RBAC', true, 'STUDENT denied ADMIN (403), allowed STUDENT (200)');

    // TEST 15: Password reset token works once and blocks reuse
    const rawResetToken = `reset_${crypto.randomBytes(32).toString('base64url')}`;
    await pool.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '30 minutes')`,
      [studentUserId, hashToken(rawResetToken)]
    );
    const resetRes = await request(server, {
      method: 'POST',
      path: '/api/auth/reset-password',
      body: {
        token: rawResetToken,
        password: NEW_PASSWORD,
        confirm_password: NEW_PASSWORD,
      },
    });
    assert.strictEqual(resetRes.status, 200);
    const resetReuseRes = await request(server, {
      method: 'POST',
      path: '/api/auth/reset-password',
      body: {
        token: rawResetToken,
        password: TEST_PASSWORD,
        confirm_password: TEST_PASSWORD,
      },
    });
    assert.strictEqual(resetReuseRes.status, 400);
    record('TEST 15', 'Password reset token is single-use and blocks reuse', true);

    // TEST 20: Existing health endpoint remains intact
    const healthRes = await request(server, { method: 'GET', path: '/api/health' });
    assert.strictEqual(healthRes.status, 200);
    assert.strictEqual(healthRes.body?.database, 'connected');
    record('TEST 20', 'Existing GET /api/health endpoint remains intact', true);
  } catch (error) {
    record('SUITE', 'Unexpected failure', false, error.message);
    process.exitCode = 1;
  } finally {
    await cleanupTestUsers();
    server.close();
    await closeDatabasePool();
  }

  const passedCount = results.filter((r) => r.passed).length;
  console.log(`\nSummary: ${passedCount}/${results.length} auth integration assertions passed.`);
}

runTests();
