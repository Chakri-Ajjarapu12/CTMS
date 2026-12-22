const logger = require('../utils/logger');

// In-memory TTL cache for optional Google Maps Directions road-time queries
const directionsCache = new Map();

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * Computes great-circle distance in kilometers between two GPS points.
 */
function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = toRad(Number(lat2) - Number(lat1));
  const dLng = toRad(Number(lng2) - Number(lng1));
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(Number(lat1))) * Math.cos(toRad(Number(lat2))) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function fetchDirectionsDurationMinutes({
  tripId,
  originLat,
  originLng,
  destLat,
  destLng,
  cacheSeconds = 45,
}) {
  const apiKey = (process.env.GOOGLE_MAPS_API_KEY || '').trim();
  if (!apiKey) return null;

  const cacheKey = `${tripId}:${Number(destLat).toFixed(4)},${Number(destLng).toFixed(4)}`;
  const cached = directionsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const params = new URLSearchParams({
    origin: `${originLat},${originLng}`,
    destination: `${destLat},${destLng}`,
    mode: 'driving',
    key: apiKey,
  });

  try {
    const res = await fetch(`https://maps.googleapis.com/maps/api/directions/json?${params.toString()}`);
    const json = await res.json();
    const leg = json?.routes?.[0]?.legs?.[0];
    if (json.status === 'OK' && leg?.duration?.value) {
      const data = {
        duration_minutes: Math.max(1, Math.ceil(leg.duration.value / 60)),
        distance_km: Number(((leg.distance?.value || 0) / 1000).toFixed(2)),
        source: 'GOOGLE_DIRECTIONS',
      };
      directionsCache.set(cacheKey, {
        data,
        expiresAt: Date.now() + cacheSeconds * 1000,
      });
      return data;
    }
  } catch (err) {
    logger.warn('Directions API lookup failed; using Haversine ETA estimate.', { message: err.message });
  }
  return null;
}

/**
 * Estimates arrival times for upcoming route stops from the latest genuine GPS reading.
 * Never fabricates precise ETAs when GPS data is missing, stale, paused, or completed.
 */
async function calculateTripEta({
  trip,
  session,
  currentLocation,
  stops = [],
  targetStopId = null,
  settings = {},
}) {
  const status = session?.tracking_status || 'NOT_STARTED';

  if (!currentLocation || !['ACTIVE', 'PAUSED'].includes(status)) {
    const reasonMap = {
      NOT_STARTED: 'ETA unavailable — driver has not started live location sharing yet.',
      STALE: 'ETA unavailable — GPS updates are stale. Waiting for fresh bus location data.',
      CONNECTION_LOST: 'ETA unavailable — bus connection interrupted.',
      COMPLETED: 'Trip has completed.',
    };
    return {
      available: false,
      is_estimate: true,
      tracking_status: status,
      reason: reasonMap[status] || 'ETA unavailable — insufficient GPS data.',
      disclaimer: 'Arrival times are estimates only and depend on live GPS and traffic.',
      next_stop: null,
      target_stop_eta: null,
      stops: [],
    };
  }

  if (!stops.length) {
    return {
      available: false,
      is_estimate: true,
      tracking_status: status,
      reason: 'ETA unavailable — no route stops configured for this trip.',
      disclaimer: 'Arrival times are estimates only.',
      next_stop: null,
      target_stop_eta: null,
      stops: [],
    };
  }

  const busLat = Number(currentLocation.latitude);
  const busLng = Number(currentLocation.longitude);

  // Locate closest stop along the sequence to estimate trip progress
  let closestIdx = 0;
  let closestDistKm = Infinity;
  stops.forEach((s, idx) => {
    const d = haversineKm(busLat, busLng, s.latitude, s.longitude);
    if (d < closestDistKm) {
      closestDistKm = d;
      closestIdx = idx;
    }
  });

  // If bus has passed very close (< 150m) to closestIdx and there is a next stop, advance next stop
  const nextStopIdx = closestDistKm < 0.15 && closestIdx + 1 < stops.length ? closestIdx + 1 : closestIdx;

  const liveSpeedKmh = Number(currentLocation.speed || 0);
  const routeAvgSpeedKmh =
    trip?.distance_km && trip?.estimated_duration_minutes
      ? Math.max(15, Math.min(60, (Number(trip.distance_km) / Number(trip.estimated_duration_minutes)) * 60))
      : 28;
  const effectiveSpeedKmh = liveSpeedKmh >= 8 ? liveSpeedKmh : routeAvgSpeedKmh;
  const speedSource = liveSpeedKmh >= 8 ? 'LIVE_SPEED' : 'ESTIMATED_AVERAGE';
  const ROAD_WINDING_FACTOR = 1.25;

  const stopEtas = [];
  let cumulativeKm = 0;

  for (let i = nextStopIdx; i < stops.length; i += 1) {
    const stop = stops[i];
    const legKm =
      i === nextStopIdx
        ? haversineKm(busLat, busLng, stop.latitude, stop.longitude) * ROAD_WINDING_FACTOR
        : haversineKm(stops[i - 1].latitude, stops[i - 1].longitude, stop.latitude, stop.longitude) *
          ROAD_WINDING_FACTOR;
    cumulativeKm += legKm;
    const estMinutes = Math.max(1, Math.round((cumulativeKm / effectiveSpeedKmh) * 60));
    const etaTime = new Date(Date.now() + estMinutes * 60 * 1000).toISOString();

    stopEtas.push({
      stop_id: stop.stop_id || stop.id,
      stop_name: stop.stop_name,
      stop_sequence: stop.stop_sequence,
      distance_km: Number(cumulativeKm.toFixed(2)),
      eta_minutes: estMinutes,
      estimated_arrival_at: etaTime,
      source: speedSource,
    });
  }

  let targetStopEta = targetStopId
    ? stopEtas.find((s) => s.stop_id === targetStopId) || null
    : stopEtas[0] || null;

  // Optional cached Google Directions enhancement for target stop or next stop
  const priorityStop = targetStopId
    ? stops.find((s) => (s.stop_id || s.id) === targetStopId)
    : stops[nextStopIdx];

  if (priorityStop && targetStopEta) {
    const gmaps = await fetchDirectionsDurationMinutes({
      tripId: trip.id,
      originLat: busLat,
      originLng: busLng,
      destLat: priorityStop.latitude,
      destLng: priorityStop.longitude,
      cacheSeconds: settings.eta_directions_cache_seconds || 45,
    });
    if (gmaps) {
      targetStopEta = {
        ...targetStopEta,
        distance_km: gmaps.distance_km,
        eta_minutes: gmaps.duration_minutes,
        estimated_arrival_at: new Date(Date.now() + gmaps.duration_minutes * 60 * 1000).toISOString(),
        source: gmaps.source,
      };
    }
  }

  return {
    available: true,
    is_estimate: true,
    tracking_status: status,
    speed_kmh: Number(effectiveSpeedKmh.toFixed(1)),
    speed_source: speedSource,
    progress_percent: Math.min(100, Math.round(((nextStopIdx + 1) / stops.length) * 100)),
    disclaimer:
      'Estimated arrival time only; actual arrival may vary with traffic, stops, and GPS signal.',
    next_stop: stopEtas[0] || null,
    target_stop_eta: targetStopEta,
    stops: stopEtas,
  };
}

module.exports = {
  haversineKm,
  calculateTripEta,
};
