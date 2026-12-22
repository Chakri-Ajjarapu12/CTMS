import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

const appRoutesSrc = readFileSync(resolve(root, 'src/routes/AppRoutes.jsx'), 'utf8');
const requiredRoutes = [
  '/driver/tracking',
  '/driver/tracking/:tripId',
  '/driver/current-trip',
  '/student/live-tracking',
  '/student/live-tracking/:tripId',
  '/staff/live-tracking',
  '/staff/live-tracking/:tripId',
  '/admin/live-tracking',
  '/admin/live-tracking/:tripId',
  '/admin/tracking-history',
  '/admin/tracking-settings',
];

for (const route of requiredRoutes) {
  assert.ok(appRoutesSrc.includes(`path="${route}"`), `Missing route ${route} in AppRoutes.jsx`);
}

const navSrc = readFileSync(resolve(root, 'src/config/navigation.js'), 'utf8');
for (const link of [
  '/driver/tracking',
  '/driver/current-trip',
  '/student/live-tracking',
  '/staff/live-tracking',
  '/admin/live-tracking',
  '/admin/tracking-history',
  '/admin/tracking-settings',
]) {
  assert.ok(navSrc.includes(link), `Missing navigation link ${link}`);
}

console.log('[PASS] Frontend live tracking routes and navigation checks passed.');
