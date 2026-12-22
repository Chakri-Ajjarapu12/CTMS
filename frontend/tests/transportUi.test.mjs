import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

// Verify all required Prompt 9 routes exist in AppRoutes.jsx
const appRoutesSrc = readFileSync(resolve(root, 'src/routes/AppRoutes.jsx'), 'utf8');
const requiredRoutes = [
  '/student/transport',
  '/student/transport/apply',
  '/student/transport/application',
  '/student/transport/pass',
  '/student/transport/history',
  '/student/transport/change-request',
  '/staff/transport',
  '/staff/transport/apply',
  '/staff/transport/application',
  '/staff/transport/pass',
  '/staff/transport/history',
  '/staff/transport/change-request',
  '/admin/transport-applications',
  '/admin/transport-applications/:id',
  '/admin/passengers',
  '/admin/transport-passes',
  '/admin/transport-passes/:id',
  '/admin/transport-passes/verify',
  '/admin/transport/change-requests',
];

for (const route of requiredRoutes) {
  assert.ok(appRoutesSrc.includes(`path="${route}"`), `Missing route ${route} in AppRoutes.jsx`);
}

// Verify role navigation links exist for ADMIN, STUDENT, STAFF
const navSrc = readFileSync(resolve(root, 'src/config/navigation.js'), 'utf8');
for (const link of [
  '/admin/transport-applications',
  '/admin/passengers',
  '/admin/transport-passes',
  '/admin/transport-passes/verify',
  '/admin/transport/change-requests',
  '/student/transport',
  '/staff/transport',
]) {
  assert.ok(navSrc.includes(link), `Missing navigation link ${link}`);
}

console.log('[PASS] Frontend route table and navigation checks passed.');
