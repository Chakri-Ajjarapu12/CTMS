const { isUuid } = require('./transportValidator');

function httpError(statusCode, message, errors = []) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.errors = errors;
  return err;
}

function validateLocationPayload(body = {}) {
  const errors = [];
  const lat = Number(body.latitude);
  const lng = Number(body.longitude);

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    errors.push({ field: 'latitude', message: 'Latitude must be a valid number between -90 and 90.' });
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    errors.push({ field: 'longitude', message: 'Longitude must be a valid number between -180 and 180.' });
  }

  let accuracy = null;
  if (body.accuracy !== undefined && body.accuracy !== null && body.accuracy !== '') {
    accuracy = Number(body.accuracy);
    if (!Number.isFinite(accuracy) || accuracy < 0) {
      errors.push({ field: 'accuracy', message: 'GPS accuracy must be a non-negative number.' });
    }
  }

  let speed = null;
  if (body.speed !== undefined && body.speed !== null && body.speed !== '') {
    speed = Number(body.speed);
    if (!Number.isFinite(speed) || speed < 0 || speed > 250) {
      errors.push({ field: 'speed', message: 'Speed must be between 0 and 250 km/h.' });
    }
  }

  let heading = null;
  if (body.heading !== undefined && body.heading !== null && body.heading !== '') {
    heading = Number(body.heading);
    if (!Number.isFinite(heading) || heading < 0 || heading >= 360) {
      errors.push({ field: 'heading', message: 'Heading must be in [0, 360) degrees.' });
    }
  }

  let deviceTimestamp = new Date();
  if (body.device_timestamp !== undefined && body.device_timestamp !== null && body.device_timestamp !== '') {
    const parsed = new Date(body.device_timestamp);
    if (Number.isNaN(parsed.getTime())) {
      errors.push({ field: 'device_timestamp', message: 'Invalid device_timestamp.' });
    } else if (parsed.getTime() > Date.now() + 5 * 60 * 1000) {
      errors.push({ field: 'device_timestamp', message: 'Device timestamp cannot be far in the future.' });
    } else {
      deviceTimestamp = parsed;
    }
  }

  if (body.vehicle_id !== undefined && body.vehicle_id !== null && !isUuid(body.vehicle_id)) {
    errors.push({ field: 'vehicle_id', message: 'Invalid vehicle_id.' });
  }
  if (body.driver_id !== undefined && body.driver_id !== null && !isUuid(body.driver_id)) {
    errors.push({ field: 'driver_id', message: 'Invalid driver_id.' });
  }

  if (errors.length) {
    throw httpError(400, 'Invalid GPS location payload.', errors);
  }

  return {
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
    accuracy: accuracy !== null ? Number(accuracy.toFixed(2)) : null,
    speed: speed !== null ? Number(speed.toFixed(2)) : null,
    heading: heading !== null ? Number(heading.toFixed(2)) : null,
    device_timestamp: deviceTimestamp.toISOString(),
    vehicle_id: body.vehicle_id || null,
    driver_id: body.driver_id || null,
  };
}

function validateTrackingSettingsPayload(body = {}) {
  const errors = [];
  const intRange = (val, min, max, field, label) => {
    if (val === undefined) return;
    const n = Number(val);
    if (!Number.isInteger(n) || n < min || n > max) {
      errors.push({ field, message: `${label} must be an integer between ${min} and ${max}.` });
    }
  };

  intRange(body.update_interval_seconds, 3, 120, 'update_interval_seconds', 'Update interval');
  intRange(body.stale_threshold_seconds, 15, 600, 'stale_threshold_seconds', 'Stale threshold');
  intRange(body.retention_days, 1, 365, 'retention_days', 'Retention days');
  intRange(body.eta_directions_cache_seconds, 10, 300, 'eta_directions_cache_seconds', 'ETA cache window');

  if (body.min_distance_meters !== undefined) {
    const n = Number(body.min_distance_meters);
    if (!Number.isFinite(n) || n < 0 || n > 5000) {
      errors.push({ field: 'min_distance_meters', message: 'Minimum distance must be between 0 and 5000 meters.' });
    }
  }
  if (body.max_accuracy_meters !== undefined) {
    const n = Number(body.max_accuracy_meters);
    if (!Number.isFinite(n) || n <= 0 || n > 5000) {
      errors.push({ field: 'max_accuracy_meters', message: 'Maximum accuracy threshold must be between 1 and 5000 meters.' });
    }
  }
  if (body.allow_driver_pause !== undefined && typeof body.allow_driver_pause !== 'boolean') {
    errors.push({ field: 'allow_driver_pause', message: 'allow_driver_pause must be boolean.' });
  }

  if (errors.length) {
    throw httpError(400, 'Invalid tracking settings.', errors);
  }
}

module.exports = {
  httpError,
  validateLocationPayload,
  validateTrackingSettingsPayload,
};
