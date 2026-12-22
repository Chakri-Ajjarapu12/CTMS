import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

const appRoutesSrc = readFileSync(resolve(root, 'src/routes/AppRoutes.jsx'), 'utf8');
const requiredRoutes = [
  '/admin/notifications',
  '/admin/notifications/announcements',
  '/admin/attendance',
  '/admin/attendance/reports',
  '/admin/attendance/:tripId',
  '/driver/attendance',
  '/driver/attendance/history',
  '/driver/attendance/:tripId',
  '/driver/notifications',
  '/student/attendance',
  '/student/notifications',
  '/staff/attendance',
  '/staff/notifications',
];

for (const route of requiredRoutes) {
  assert.ok(appRoutesSrc.includes(`path="${route}"`), `Missing route ${route} in AppRoutes.jsx`);
}

const navSrc = readFileSync(resolve(root, 'src/config/navigation.js'), 'utf8');
for (const link of [
  '/admin/attendance',
  '/admin/attendance/reports',
  '/admin/notifications/announcements',
  '/driver/attendance',
  '/driver/notifications',
  '/student/attendance',
  '/staff/attendance',
  '/staff/notifications',
]) {
  assert.ok(navSrc.includes(link), `Missing navigation link ${link}`);
}

console.log('[PASS] Frontend operations, attendance, and notifications routes verified.');
