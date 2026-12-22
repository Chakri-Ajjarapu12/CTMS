/**
 * Phase 1 Unit Security Tests:
 * - Environment configuration validation (development vs production secret guards)
 * - Structured log redaction (passwords, JWTs, Postgres URIs, token query params)
 * - Audit log secret redaction
 * - Error handler sanitization (no SQL syntax/stack leaks)
 *
 * Run: npm run security:unit
 */
const assert = require('assert');
const env = require('../src/config/env');
const logger = require('../src/utils/logger');
const { sanitizeAuditValue } = require('../src/services/auditService');
const errorHandler = require('../src/middleware/errorHandler');

const results = [];

function record(id, label, passed, detail = '') {
  results.push({ id, label, passed, detail });
  console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id}: ${label}${detail ? ` — ${detail}` : ''}`);
}

const VALID_PROD_ENV = {
  NODE_ENV: 'production',
  PORT: '5000',
  DATABASE_URL: 'postgresql://ctms_app:StrongProdPass99@db.example.edu:5432/ctms_prod',
  DB_SSL: 'true',
  DB_SSL_REJECT_UNAUTHORIZED: 'true',
  FRONTEND_URL: 'https://ctms.aitam.edu.in',
  JWT_ACCESS_SECRET: 'a'.repeat(47).replace(/a$/, 'b') + '1234567890abcdef1234567890abcdef',
  JWT_ACCESS_EXPIRES_IN: '15m',
  JWT_REFRESH_EXPIRES_IN: '7d',
  PASS_TOKEN_SECRET: '9f8e7d6c5b4a32109f8e7d6c5b4a32109f8e7d6c5b4a3210',
  BCRYPT_SALT_ROUNDS: '12',
  COOKIE_SECURE: 'true',
  COOKIE_SAME_SITE: 'lax',
  REQUIRE_EMAIL_VERIFICATION: 'true',
};

function runTests() {
  // 0. Regression: importing env.js does not throw, remains frozen, and exposes loadAndValidateEnv
  assert.strictEqual(Object.isFrozen(env), true, 'Exported env config must remain frozen');
  assert.strictEqual(
    typeof env.loadAndValidateEnv,
    'function',
    'env.loadAndValidateEnv must be defined before freezing'
  );
  record('SEC-UNIT 0', 'env.js imports cleanly, stays frozen, and exposes loadAndValidateEnv', true);

  // 1. Valid production configuration succeeds & locks secrets
  const prodCfg = env.loadAndValidateEnv({
    ...VALID_PROD_ENV,
    JWT_ACCESS_SECRET: '8f1c2d3e4b5a69788f1c2d3e4b5a69788f1c2d3e4b5a6978',
  });
  assert.strictEqual(prodCfg.isProduction, true);
  assert.strictEqual(prodCfg.db.ssl, true);
  assert.strictEqual(prodCfg.auth.cookieSecure, true);
  record('SEC-UNIT 1', 'Valid production env passes validation', true);

  // 2. Missing JWT_ACCESS_SECRET rejected without leaking secrets
  assert.throws(
    () => env.loadAndValidateEnv({ ...VALID_PROD_ENV, JWT_ACCESS_SECRET: '' }),
    /JWT_ACCESS_SECRET is required/
  );
  record('SEC-UNIT 2', 'Missing JWT_ACCESS_SECRET rejected', true);

  // 3. Insecure development secret rejected in production
  assert.throws(
    () =>
      env.loadAndValidateEnv({
        ...VALID_PROD_ENV,
        JWT_ACCESS_SECRET: 'ctms-local-development-secret-change-before-production-948c3b3f',
      }),
    /insecure or development-default/
  );
  record('SEC-UNIT 3', 'Insecure dev JWT secret rejected in production', true);

  // 4. Insecure cookie, wildcard CORS, localhost origin, and missing PASS_TOKEN_SECRET rejected in production
  assert.throws(
    () =>
      env.loadAndValidateEnv({
        ...VALID_PROD_ENV,
        JWT_ACCESS_SECRET: '8f1c2d3e4b5a69788f1c2d3e4b5a69788f1c2d3e4b5a6978',
        COOKIE_SECURE: 'false',
      }),
    /COOKIE_SECURE must be true/
  );
  assert.throws(
    () =>
      env.loadAndValidateEnv({
        ...VALID_PROD_ENV,
        JWT_ACCESS_SECRET: '8f1c2d3e4b5a69788f1c2d3e4b5a69788f1c2d3e4b5a6978',
        FRONTEND_URL: '*',
      }),
    /wildcard/
  );
  assert.throws(
    () =>
      env.loadAndValidateEnv({
        ...VALID_PROD_ENV,
        JWT_ACCESS_SECRET: '8f1c2d3e4b5a69788f1c2d3e4b5a69788f1c2d3e4b5a6978',
        FRONTEND_URL: 'http://localhost:5173',
      }),
    /localhost/
  );
  assert.throws(
    () =>
      env.loadAndValidateEnv({
        ...VALID_PROD_ENV,
        JWT_ACCESS_SECRET: '8f1c2d3e4b5a69788f1c2d3e4b5a69788f1c2d3e4b5a6978',
        PASS_TOKEN_SECRET: '',
      }),
    /PASS_TOKEN_SECRET/
  );
  record('SEC-UNIT 4', 'Unsafe production flags (cookie/CORS/PASS_TOKEN_SECRET) rejected', true);

  // 5. Production DB_PASSWORD empty/dev-default rejected when DATABASE_URL is absent
  assert.throws(
    () =>
      env.loadAndValidateEnv({
        ...VALID_PROD_ENV,
        DATABASE_URL: '',
        DB_HOST: 'db.internal',
        DB_NAME: 'ctms_prod',
        DB_USER: 'ctms_app',
        DB_PASSWORD: 'ctms_local_dev',
        JWT_ACCESS_SECRET: '8f1c2d3e4b5a69788f1c2d3e4b5a69788f1c2d3e4b5a6978',
      }),
    /insecure development default/
  );
  record('SEC-UNIT 5', 'Insecure DB_PASSWORD rejected in production', true);

  // 6. Structured logger redacts secrets, JWTs, connection URIs, and token URLs
  const redactedLog = logger.redactValue({
    password: 'MySecretPassword!1',
    db_password: 'pgpass',
    authorization: 'Bearer aaa.bbb.ccc',
    dsn: 'postgresql://postgres:supersecret@db.internal:5432/ctms',
    link: 'https://ctms.edu/reset-password?token=rawsecrettoken123',
    nested: { api_key: 'AIzaTestKey', safe: 'ok' },
  });
  assert.strictEqual(redactedLog.password, '[REDACTED]');
  assert.strictEqual(redactedLog.db_password, '[REDACTED]');
  assert.strictEqual(redactedLog.authorization, '[REDACTED]');
  assert.ok(!redactedLog.dsn.includes('supersecret'));
  assert.ok(!redactedLog.link.includes('rawsecrettoken123'));
  assert.strictEqual(redactedLog.nested.api_key, '[REDACTED]');
  assert.strictEqual(redactedLog.nested.safe, 'ok');
  record('SEC-UNIT 6', 'Logger redacts sensitive keys, DSNs, Bearer JWTs & token URLs', true);

  // 7. Audit sanitizer strips authentication & credential fields
  const sanitizedAudit = sanitizeAuditValue({
    role: 'ADMIN',
    password_hash: '$2b$12$hash',
    jwt_access_secret: 'abc',
    refresh_token: 'xyz',
    reset_token: '123',
  });
  assert.strictEqual(sanitizedAudit.role, 'ADMIN');
  assert.strictEqual(sanitizedAudit.password_hash, '[REDACTED]');
  assert.strictEqual(sanitizedAudit.jwt_access_secret, '[REDACTED]');
  assert.strictEqual(sanitizedAudit.refresh_token, '[REDACTED]');
  assert.strictEqual(sanitizedAudit.reset_token, '[REDACTED]');
  record('SEC-UNIT 7', 'Audit sanitizer redacts credential and token keys', true);

  // 8. Error handler maps PostgreSQL 22P02 cleanly and never leaks stack traces in JSON
  let statusSent = null;
  let bodySent = null;
  const mockRes = {
    status(code) {
      statusSent = code;
      return this;
    },
    json(payload) {
      bodySent = payload;
    },
  };
  errorHandler(
    Object.assign(new Error('invalid input syntax for type uuid: "foo"'), {
      code: '22P02',
      stack: 'Error: secret stack line',
    }),
    { method: 'GET', originalUrl: '/api/vehicles/foo', correlationId: 'corr-1234' },
    mockRes,
    () => {}
  );
  assert.strictEqual(statusSent, 400);
  assert.strictEqual(bodySent.stack, undefined);
  assert.strictEqual(bodySent.correlation_id, 'corr-1234');
  assert.ok(!bodySent.message.includes('syntax for type uuid'));
  record('SEC-UNIT 8', 'Error handler hides raw SQL details and stack traces', true);

  const passed = results.filter((r) => r.passed).length;
  console.log(`\nSummary: ${passed}/${results.length} security unit assertions passed.`);
}

runTests();
