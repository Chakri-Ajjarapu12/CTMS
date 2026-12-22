import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const appRoutesSrc = readFileSync(resolve(root, 'src/routes/AppRoutes.jsx'), 'utf8');

const requiredRoutes = [
  '/admin/analytics',
  '/admin/reports',
  '/admin/system',
  '/admin/system/users',
  '/admin/system/roles',
  '/admin/system/settings',
  '/admin/system/notifications',
  '/admin/system/audit-logs',
  '/admin/system/health',
  '/admin/system/backups',
];

for (const route of requiredRoutes) {
  assert.ok(appRoutesSrc.includes(`path="${route}"`), `Missing route ${route} in AppRoutes.jsx`);
}

const navSrc = readFileSync(resolve(root, 'src/config/navigation.js'), 'utf8');
for (const link of ['/admin/analytics', '/admin/reports', '/admin/system']) {
  assert.ok(navSrc.includes(link), `Missing navigation link ${link}`);
}

console.log('[PASS] Frontend Admin Control Panel, Analytics, and Reports routes verified.');
