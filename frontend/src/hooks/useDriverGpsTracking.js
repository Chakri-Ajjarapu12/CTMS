import { useCallback, useEffect, useRef, useState } from 'react';
import { emitTrackingEvent, getOrConnectTrackingSocket } from '../services/socketService';
import { sendTripLocation } from '../services/trackingService';

function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Browser Geolocation API hook for drivers sharing live GPS while an active trip runs.
 * Uses genuine navigator.geolocation.watchPosition() readings only — never simulates coordinates.
 */
export function useDriverGpsTracking({
  tripId,
  vehicleId,
  isTrackingActive,
  updateIntervalSeconds = 8,
  minDistanceMeters = 10,
  maxAccuracyMeters = 150,
}) {
  const [permissionState, setPermissionState] = useState('prompt'); // 'prompt' | 'granted' | 'denied' | 'unsupported'
  const [gpsStatus, setGpsStatus] = useState('IDLE'); // 'IDLE' | 'ACQUIRING' | 'SHARING' | 'POOR_ACCURACY' | 'ERROR' | 'OFFLINE' | 'BACKGROUND_PAUSED'
  const [gpsError, setGpsError] = useState('');
  const [lastPosition, setLastPosition] = useState(null);
  const [lastSentAt, setLastSentAt] = useState(null);
  const [socketConnected, setSocketConnected] = useState(false);

  const watchIdRef = useRef(null);
  const lastSentRef = useRef({ lat: null, lng: null, timeMs: 0 });
  const sendingRef = useRef(false);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setPermissionState('unsupported');
      setGpsStatus('ERROR');
      setGpsError('Geolocation is not supported by this browser.');
      return;
    }
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((res) => {
          setPermissionState(res.state);
          res.onchange = () => setPermissionState(res.state);
        })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    const s = getOrConnectTrackingSocket();
    if (!s) return undefined;
    const onConnect = () => setSocketConnected(true);
    const onDisconnect = () => setSocketConnected(false);
    setSocketConnected(Boolean(s.connected));
    s.on('connect', onConnect);
    s.on('disconnect', onDisconnect);
    return () => {
      s.off('connect', onConnect);
      s.off('disconnect', onDisconnect);
    };
  }, []);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden && isTrackingActive) {
        setGpsStatus('BACKGROUND_PAUSED');
      } else if (!document.hidden && isTrackingActive) {
        setGpsStatus((prev) => (prev === 'BACKGROUND_PAUSED' ? 'ACQUIRING' : prev));
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isTrackingActive]);

  const dispatchPosition = useCallback(
    async (coords, timestampMs) => {
      if (!tripId || sendingRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setGpsStatus('OFFLINE');
        setGpsError('Network offline. Location sharing will resume automatically when online.');
        return;
      }

      const lat = Number(coords.latitude);
      const lng = Number(coords.longitude);
      const accuracy = coords.accuracy !== null && coords.accuracy !== undefined ? Number(coords.accuracy) : null;
      const speedKmh =
        coords.speed !== null && coords.speed !== undefined && Number.isFinite(coords.speed)
          ? Math.max(0, Number((coords.speed * 3.6).toFixed(2)))
          : null;
      const heading =
        coords.heading !== null &&
        coords.heading !== undefined &&
        Number.isFinite(coords.heading) &&
        coords.heading >= 0 &&
        coords.heading < 360
          ? Number(coords.heading.toFixed(2))
          : null;

      setLastPosition({ latitude: lat, longitude: lng, accuracy, speed: speedKmh, heading });

      const nowMs = Date.now();
      const prev = lastSentRef.current;
      const elapsedSec = (nowMs - prev.timeMs) / 1000;
      const movedMeters =
        prev.lat !== null && prev.lng !== null
          ? haversineMeters(prev.lat, prev.lng, lat, lng)
          : Infinity;

      if (prev.timeMs > 0 && elapsedSec < updateIntervalSeconds && movedMeters < minDistanceMeters) {
        return;
      }

      if (accuracy !== null && accuracy > maxAccuracyMeters) {
        setGpsStatus('POOR_ACCURACY');
        setGpsError(`Low GPS accuracy (±${Math.round(accuracy)} m). Waiting for a clearer signal.`);
      } else {
        setGpsError('');
      }

      const payload = {
        trip_id: tripId,
        vehicle_id: vehicleId || undefined,
        latitude: lat,
        longitude: lng,
        accuracy,
        speed: speedKmh,
        heading,
        device_timestamp: new Date(timestampMs || nowMs).toISOString(),
      };

      sendingRef.current = true;
      try {
        const sockRes = await emitTrackingEvent('tracking:location', payload);
        if (!sockRes?.success && sockRes?.offline) {
          await sendTripLocation(tripId, payload);
        }
        lastSentRef.current = { lat, lng, timeMs: nowMs };
        setLastSentAt(new Date(nowMs).toISOString());
        if (!(accuracy !== null && accuracy > maxAccuracyMeters)) {
          setGpsStatus('SHARING');
        }
      } catch (err) {
        setGpsStatus('ERROR');
        setGpsError(err.message || 'Failed to transmit GPS location.');
      } finally {
        sendingRef.current = false;
      }
    },
    [tripId, vehicleId, updateIntervalSeconds, minDistanceMeters, maxAccuracyMeters]
  );

  useEffect(() => {
    if (!isTrackingActive || !tripId) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (!isTrackingActive) setGpsStatus('IDLE');
      return undefined;
    }

    if (!navigator.geolocation) {
      setPermissionState('unsupported');
      setGpsStatus('ERROR');
      setGpsError('Browser geolocation is unavailable on this device.');
      return undefined;
    }

    setGpsStatus('ACQUIRING');
    setGpsError('');

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setPermissionState('granted');
        dispatchPosition(pos.coords, pos.timestamp);
      },
      (err) => {
        if (err.code === 1) {
          setPermissionState('denied');
          setGpsStatus('ERROR');
          setGpsError('Location permission denied. Enable GPS access in your browser settings to share live location.');
        } else if (err.code === 2) {
          setGpsStatus('ERROR');
          setGpsError('GPS position unavailable. Move to an area with clearer sky or enable device location services.');
        } else if (err.code === 3) {
          setGpsStatus('ERROR');
          setGpsError('GPS acquisition timed out. Retrying automatically...');
        } else {
          setGpsStatus('ERROR');
          setGpsError(err.message || 'Unknown GPS error.');
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 4000,
        timeout: 15000,
      }
    );

    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [isTrackingActive, tripId, dispatchPosition]);

  return {
    permissionState,
    gpsStatus,
    gpsError,
    lastPosition,
    lastSentAt,
    socketConnected,
  };
}

export default useDriverGpsTracking;
