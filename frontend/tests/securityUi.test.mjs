import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

function walkFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...walkFiles(full));
    } else if (/\.(js|jsx|mjs)$/.test(entry)) {
      results.push(full);
    }
  }
  return results;
}

const srcFiles = walkFiles(resolve(root, 'src'));
const forbiddenServerEnvRefs = [
  'JWT_ACCESS_SECRET',
  'PASS_TOKEN_SECRET',
  'FCM_SERVER_KEY',
  'DB_PASSWORD',
  'DATABASE_URL',
  'SMTP_PASSWORD',
];

for (const file of srcFiles) {
  const src = readFileSync(file, 'utf8');
  for (const key of forbiddenServerEnvRefs) {
    assert.ok(!src.includes(key), `Forbidden backend secret reference "${key}" found in ${file}`);
  }
  if (!file.endsWith('PwaUpdateBanner.jsx')) {
    assert.ok(!src.includes('localStorage.setItem(\'access'), `Insecure token storage in ${file}`);
    assert.ok(!src.includes('localStorage.setItem("access'), `Insecure token storage in ${file}`);
  }
}

const apiSrc = readFileSync(resolve(root, 'src/services/api.js'), 'utf8');
assert.ok(apiSrc.includes('inMemoryAccessToken'), 'Access token must stay in memory');
assert.ok(apiSrc.includes('withCredentials: true'), 'HttpOnly cookie credential mode required');

const authCtxSrc = readFileSync(resolve(root, 'src/context/AuthContext.jsx'), 'utf8');
assert.ok(authCtxSrc.includes('disconnectTrackingSocket()'), 'AuthContext must disconnect socket on logout/expiry');

const loginSrc = readFileSync(resolve(root, 'src/pages/auth/Login.jsx'), 'utf8');
assert.ok(
  loginSrc.includes('fromPath.startsWith(`/${loggedInUser.role.toLowerCase()}/`)'),
  'Login redirect must restrict destination to user role path'
);

const envExampleSrc = readFileSync(resolve(root, '.env.example'), 'utf8');
for (const key of forbiddenServerEnvRefs) {
  assert.ok(!envExampleSrc.includes(key), `Secret key ${key} must not appear in frontend/.env.example`);
}

// Verify every sidebar navigation target in ROLE_NAVIGATION exists in AppRoutes.jsx
const appRoutesSrc = readFileSync(resolve(root, 'src/routes/AppRoutes.jsx'), 'utf8');
const navSrc = readFileSync(resolve(root, 'src/config/navigation.js'), 'utf8');
const navTargets = [...navSrc.matchAll(/to:\s*'([^']+)'/g)].map((m) => m[1]);
assert.ok(navTargets.length > 0, 'Expected navigation targets in navigation.js');
for (const target of navTargets) {
  assert.ok(
    appRoutesSrc.includes(`path="${target}"`),
    `Navigation target ${target} is missing from AppRoutes.jsx`
  );
}

console.log('[PASS] Frontend security, token storage & navigation completeness checks verified.');
