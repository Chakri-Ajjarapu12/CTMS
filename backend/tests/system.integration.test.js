/**
 * Final Integration & Security Verification Suite (Prompt 12):
 * Admin Control Panel, Analytics, Centralized Reports/Exports, Audit Logs,
 * System Settings, Backup Metadata, Health/Readiness, and RBAC Hardening.
 *
 * Run: npm run system:verify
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

function request(server, { method, path, body, token, binary = false }) {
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
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          if (binary) {
            resolve({ status: res.statusCode, headers: res.headers, buffer: buf });
            return;
          }
          let json = null;
          try {
            json = buf.length ? JSON.parse(buf.toString('utf8')) : null;
          } catch {
            json = buf.toString('utf8');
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

async function runTests() {
  const server = app.listen(0);
  const createdUserIds = [];
  const createdBackupIds = [];
  let originalSettings = null;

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
      createdUserIds.push(r.rows[0].id);
      return { id: r.rows[0].id, token: signAccessToken({ userId: r.rows[0].id, role: roleName }) };
    };

    const admin = await createUser('ADMIN', 'Sys Admin', 'sysadm');
    const student = await createUser('STUDENT', 'Sys Student', 'sysstu');

    // TEST 1: Health, Readiness & Correlation ID
    const health = await request(server, { method: 'GET', path: '/api/health' });
    assert.strictEqual(health.status, 200);
    assert.ok(health.headers['x-request-id'], 'Expected X-Request-Id header');

    const ready = await request(server, { method: 'GET', path: '/api/health/ready' });
    assert.strictEqual(ready.status, 200);
    assert.strictEqual(ready.body.ready, true);
    record('TEST 1', 'Health, readiness probe, and correlation ID work', true);

    // TEST 2: RBAC prevents non-admins from Admin System, Analytics, Reports & Audit Logs
    for (const p of [
      '/api/admin/system/users',
      '/api/admin/system/settings',
      '/api/admin/system/audit-logs',
      '/api/admin/analytics',
      '/api/admin/reports',
    ]) {
      const denied = await request(server, { method: 'GET', path: p, token: student.token });
      assert.strictEqual(denied.status, 403, `Expected 403 on ${p}`);
    }
    record('TEST 2', 'Student denied access to Admin Control, Analytics, Reports & Audit Logs', true);

    // TEST 3: User Administration (suspend, restore, self-lockout guard, password reset)
    const usersList = await request(server, {
      method: 'GET',
      path: `/api/admin/system/users?search=${RUN_ID}`,
      token: admin.token,
    });
    assert.strictEqual(usersList.status, 200);
    assert.ok(usersList.body.data.items.length >= 2);
    assert.strictEqual(usersList.body.data.items[0].password_hash, undefined);

    const selfLock = await request(server, {
      method: 'PATCH',
      path: `/api/admin/system/users/${admin.id}/status`,
      token: admin.token,
      body: { account_status: 'SUSPENDED' },
    });
    assert.strictEqual(selfLock.status, 409);

    const susp = await request(server, {
      method: 'PATCH',
      path: `/api/admin/system/users/${student.id}/status`,
      token: admin.token,
      body: { account_status: 'SUSPENDED', reason: 'Verification suspension' },
    });
    assert.strictEqual(susp.status, 200);
    assert.strictEqual(susp.body.data.user.account_status, 'SUSPENDED');

    const restore = await request(server, {
      method: 'PATCH',
      path: `/api/admin/system/users/${student.id}/status`,
      token: admin.token,
      body: { account_status: 'ACTIVE' },
    });
    assert.strictEqual(restore.status, 200);
    assert.strictEqual(restore.body.data.user.account_status, 'ACTIVE');
    record('TEST 3', 'User administration & self-lockout guard verified', true);

    // TEST 4: System Settings validation & persistence
    const curSet = await request(server, {
      method: 'GET',
      path: '/api/admin/system/settings',
      token: admin.token,
    });
    assert.strictEqual(curSet.status, 200);
    originalSettings = curSet.body.data.settings;

    const badSet = await request(server, {
      method: 'PUT',
      path: '/api/admin/system/settings',
      token: admin.token,
      body: { pass_validity_days: 9999 },
    });
    assert.strictEqual(badSet.status, 400);

    const okSet = await request(server, {
      method: 'PUT',
      path: '/api/admin/system/settings',
      token: admin.token,
      body: { driver_license_warning_days: 45 },
    });
    assert.strictEqual(okSet.status, 200);
    assert.strictEqual(okSet.body.data.settings.driver_license_warning_days, 45);
    record('TEST 4', 'System settings validation and persistence work', true);

    // TEST 5: Analytics, Reports & CSV/XLSX/PDF Exports
    const analytics = await request(server, {
      method: 'GET',
      path: '/api/admin/analytics?preset=30d',
      token: admin.token,
    });
    assert.strictEqual(analytics.status, 200);
    assert.ok(analytics.body.data.overview);

    const reportJson = await request(server, {
      method: 'GET',
      path: '/api/admin/reports?report_type=routes',
      token: admin.token,
    });
    assert.strictEqual(reportJson.status, 200);

    const expCsv = await request(server, {
      method: 'GET',
      path: '/api/admin/reports/export?report_type=routes&format=csv',
      token: admin.token,
      binary: true,
    });
    assert.strictEqual(expCsv.status, 200);

    const expXlsx = await request(server, {
      method: 'GET',
      path: '/api/admin/reports/export?report_type=routes&format=xlsx',
      token: admin.token,
      binary: true,
    });
    assert.strictEqual(expXlsx.status, 200);
    assert.strictEqual(expXlsx.buffer[0], 0x50);
    assert.strictEqual(expXlsx.buffer[1], 0x4b);

    const expPdf = await request(server, {
      method: 'GET',
      path: '/api/admin/reports/export?report_type=routes&format=pdf',
      token: admin.token,
      binary: true,
    });
    assert.strictEqual(expPdf.status, 200);
    assert.ok(expPdf.buffer.toString('ascii').startsWith('%PDF-1.4'));
    record('TEST 5', 'Analytics dashboard and CSV/XLSX/PDF report exports work', true);

    // TEST 6: Audit Logs & Backup Metadata Ledger
    const audits = await request(server, {
      method: 'GET',
      path: '/api/admin/system/audit-logs?action=EXPORT_REPORT',
      token: admin.token,
    });
    assert.strictEqual(audits.status, 200);
    assert.ok(audits.body.data.items.length >= 1);

    const recBak = await request(server, {
      method: 'POST',
      path: '/api/admin/system/backups',
      token: admin.token,
      body: {
        backup_label: `test_backup_${RUN_ID}`,
        backup_type: 'MANUAL',
        storage_location: 's3://ctms-backups/test.dump',
      },
    });
    assert.strictEqual(recBak.status, 201);
    const bakId = recBak.body.data.backup.id;
    createdBackupIds.push(bakId);

    const verBak = await request(server, {
      method: 'PATCH',
      path: `/api/admin/system/backups/${bakId}/verify`,
      token: admin.token,
      body: { status: 'VERIFIED' },
    });
    assert.strictEqual(verBak.status, 200);
    assert.strictEqual(verBak.body.data.backup.status, 'VERIFIED');
    record('TEST 6', 'Audit log querying and backup verification metadata work', true);
  } catch (err) {
    record('SUITE', 'Unexpected failure', false, err.message);
    process.exitCode = 1;
  } finally {
    try {
      if (originalSettings) {
        await pool.query(
          `UPDATE system_settings SET driver_license_warning_days = $1 WHERE id = 1`,
          [originalSettings.driver_license_warning_days || 30]
        );
      }
      if (createdBackupIds.length) {
        await pool.query(`DELETE FROM backup_records WHERE id = ANY($1::uuid[])`, [createdBackupIds]);
      }
      if (createdUserIds.length) {
        await pool.query(`DELETE FROM audit_logs WHERE user_id = ANY($1::uuid[]) OR entity_id = ANY($2::text[])`, [
          createdUserIds,
          createdUserIds,
        ]);
        await pool.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [createdUserIds]);
      }
    } catch (cleanupErr) {
      console.error('Cleanup error:', cleanupErr.message);
    }
    server.close();
    await closeDatabasePool();
  }

  const passed = results.filter((r) => r.passed).length;
  console.log(`\nSummary: ${passed}/${results.length} system integration test groups passed.`);
}

runTests();
