const assert = require('assert');
const { haversineKm, calculateTripEta } = require('../src/services/etaService');
const { validateLocationPayload, validateTrackingSettingsPayload } = require('../src/validators/trackingValidator');

async function runTests() {
  // 1. Coordinate validation
  const valid = validateLocationPayload({
    latitude: 18.6095,
    longitude: 84.2345,
    accuracy: 12.4,
    speed: 36,
    heading: 180,
  });
  assert.strictEqual(valid.latitude, 18.6095);
  assert.throws(() => validateLocationPayload({ latitude: 95, longitude: 84 }), /Invalid GPS/);
  assert.throws(() => validateLocationPayload({ latitude: 18, longitude: -181 }), /Invalid GPS/);
  assert.throws(() => validateLocationPayload({ latitude: 18, longitude: 84, heading: 360 }), /Invalid GPS/);

  // 2. Settings validation
  assert.throws(
    () => validateTrackingSettingsPayload({ stale_threshold_seconds: 5 }),
    /Invalid tracking settings/
  );

  // 3. Haversine distance
  const dist = haversineKm(18.6095, 84.2345, 18.5672, 84.1951);
  assert.ok(dist > 4 && dist < 8, `Expected ~6 km, got ${dist}`);

  // 4. ETA unavailable when NOT_STARTED or STALE
  const unavailable = await calculateTripEta({
    trip: { id: 't1' },
    session: { tracking_status: 'NOT_STARTED' },
    currentLocation: null,
    stops: [],
  });
  assert.strictEqual(unavailable.available, false);
  assert.ok(unavailable.reason.includes('ETA unavailable'));

  const staleEta = await calculateTripEta({
    trip: { id: 't1' },
    session: { tracking_status: 'STALE' },
    currentLocation: { latitude: 18.6095, longitude: 84.2345 },
    stops: [{ stop_id: 's1', stop_name: 'Stop 1', stop_sequence: 1, latitude: 18.5672, longitude: 84.1951 }],
  });
  assert.strictEqual(staleEta.available, false);
  assert.ok(staleEta.reason.includes('stale'));

  // 5. Valid ETA estimate when ACTIVE
  const liveEta = await calculateTripEta({
    trip: { id: 't1', distance_km: 15, estimated_duration_minutes: 30 },
    session: { tracking_status: 'ACTIVE' },
    currentLocation: { latitude: 18.6095, longitude: 84.2345, speed: 30 },
    stops: [{ stop_id: 's1', stop_name: 'AITAM Gate', stop_sequence: 1, latitude: 18.5672, longitude: 84.1951 }],
    targetStopId: 's1',
  });
  assert.strictEqual(liveEta.available, true);
  assert.strictEqual(liveEta.is_estimate, true);
  assert.ok(liveEta.target_stop_eta.eta_minutes >= 1);

  console.log('[PASS] All ETA & tracking validation unit tests passed.');
}

runTests();
