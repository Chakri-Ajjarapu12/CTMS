import { useEffect, useRef, useState } from 'react';
import { Bus, MapPin } from 'lucide-react';
import TrackingStatusBadge from './TrackingStatusBadge';
import './tracking.css';

const GOOGLE_MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
let mapsLoaderPromise = null;

function loadGoogleMapsScript() {
  if (!GOOGLE_MAPS_KEY) return Promise.resolve(null);
  if (window.google?.maps) return Promise.resolve(window.google.maps);
  if (!mapsLoaderPromise) {
    mapsLoaderPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_KEY)}&libraries=geometry`;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve(window.google.maps);
      script.onerror = () => reject(new Error('Failed to load Google Maps JavaScript API.'));
      document.head.appendChild(script);
    });
  }
  return mapsLoaderPromise;
}

/**
 * Interactive live tracking map powered by Google Maps JS API when VITE_GOOGLE_MAPS_API_KEY
 * is configured, with a clean coordinate & stop-progress fallback when unconfigured.
 * Updates markers in place without reloading the map, and never invents fake GPS points.
 */
export default function LiveTrackingMap({
  buses = [],
  stops = [],
  historyPath = [],
  selectedTripId = null,
  onSelectBus = null,
  center = { lat: 18.5672, lng: 84.1951 },
  zoom = 12,
}) {
  const mapElRef = useRef(null);
  const mapObjRef = useRef(null);
  const busMarkersRef = useRef(new Map());
  const staticOverlaysRef = useRef([]);
  const [mapsReady, setMapsReady] = useState(false);
  const [mapsError, setMapsError] = useState('');

  useEffect(() => {
    if (!GOOGLE_MAPS_KEY) return undefined;
    let mounted = true;
    loadGoogleMapsScript()
      .then((gmaps) => {
        if (!mounted || !gmaps || !mapElRef.current) return;
        if (!mapObjRef.current) {
          mapObjRef.current = new gmaps.Map(mapElRef.current, {
            center,
            zoom,
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: true,
          });
        }
        setMapsReady(true);
      })
      .catch((err) => {
        if (mounted) setMapsError(err.message);
      });
    return () => {
      mounted = false;
    };
  }, [center.lat, center.lng, zoom]);

  // Draw route stops, start/destination markers, and optional history polyline
  useEffect(() => {
    const map = mapObjRef.current;
    const gmaps = window.google?.maps;
    if (!mapsReady || !map || !gmaps) return;

    staticOverlaysRef.current.forEach((o) => o.setMap(null));
    staticOverlaysRef.current = [];

    if (stops.length > 0) {
      const path = stops.map((s) => ({ lat: Number(s.latitude), lng: Number(s.longitude) }));
      const polyline = new gmaps.Polyline({
        path,
        geodesic: true,
        strokeColor: '#12366B',
        strokeOpacity: 0.85,
        strokeWeight: 4,
      });
      polyline.setMap(map);
      staticOverlaysRef.current.push(polyline);

      stops.forEach((stop, idx) => {
        const isFirst = idx === 0;
        const isLast = idx === stops.length - 1;
        const marker = new gmaps.Marker({
          position: { lat: Number(stop.latitude), lng: Number(stop.longitude) },
          map,
          title: `${stop.stop_sequence}. ${stop.stop_name}`,
          label: {
            text: isFirst ? 'S' : isLast ? 'D' : String(stop.stop_sequence),
            color: '#FFFFFF',
            fontSize: '11px',
            fontWeight: '700',
          },
          icon: {
            path: gmaps.SymbolPath.CIRCLE,
            scale: isFirst || isLast ? 11 : 8,
            fillColor: isFirst ? '#16A36A' : isLast ? '#E53935' : '#1677F2',
            fillOpacity: 1,
            strokeColor: '#FFFFFF',
            strokeWeight: 2,
          },
        });
        staticOverlaysRef.current.push(marker);
      });
    }

    if (historyPath.length > 1) {
      const histLine = new gmaps.Polyline({
        path: historyPath.map((p) => ({ lat: Number(p.latitude), lng: Number(p.longitude) })),
        geodesic: true,
        strokeColor: '#1677F2',
        strokeOpacity: 0.9,
        strokeWeight: 5,
      });
      histLine.setMap(map);
      staticOverlaysRef.current.push(histLine);
    }
  }, [mapsReady, stops, historyPath]);

  // Update bus markers incrementally in place
  useEffect(() => {
    const map = mapObjRef.current;
    const gmaps = window.google?.maps;
    if (!mapsReady || !map || !gmaps) return;

    const seenIds = new Set();
    const validBuses = buses.filter(
      (b) => b.latitude !== null && b.latitude !== undefined && b.longitude !== null && b.longitude !== undefined
    );

    validBuses.forEach((bus) => {
      const key = bus.trip_id || bus.vehicle_id;
      seenIds.add(key);
      const targetPos = { lat: Number(bus.latitude), lng: Number(bus.longitude) };
      const isLive = bus.tracking_status === 'ACTIVE';
      const fillColor = isLive ? '#16A36A' : bus.tracking_status === 'STALE' ? '#F5A623' : '#E53935';

      let marker = busMarkersRef.current.get(key);
      if (!marker) {
        marker = new gmaps.Marker({
          position: targetPos,
          map,
          title: `${bus.registration_number || 'Bus'} — ${bus.route_code || ''}`,
          icon: {
            path: gmaps.SymbolPath.FORWARD_CLOSED_ARROW,
            scale: 6,
            fillColor,
            fillOpacity: isLive ? 1 : 0.75,
            strokeColor: '#12366B',
            strokeWeight: 2,
            rotation: Number(bus.heading || 0),
          },
          zIndex: selectedTripId === bus.trip_id ? 999 : 50,
        });
        if (onSelectBus) {
          marker.addListener('click', () => onSelectBus(bus));
        }
        busMarkersRef.current.set(key, marker);
      } else {
        // Smooth transition ONLY between previous genuine coordinate and new genuine coordinate
        const startPos = marker.getPosition();
        if (startPos) {
          const startLat = startPos.lat();
          const startLng = startPos.lng();
          const startTime = performance.now();
          const duration = 500;
          const animate = (now) => {
            const t = Math.min(1, (now - startTime) / duration);
            marker.setPosition({
              lat: startLat + (targetPos.lat - startLat) * t,
              lng: startLng + (targetPos.lng - startLng) * t,
            });
            if (t < 1) requestAnimationFrame(animate);
          };
          requestAnimationFrame(animate);
        } else {
          marker.setPosition(targetPos);
        }
        marker.setIcon({
          path: gmaps.SymbolPath.FORWARD_CLOSED_ARROW,
          scale: 6,
          fillColor,
          fillOpacity: isLive ? 1 : 0.75,
          strokeColor: '#12366B',
          strokeWeight: 2,
          rotation: Number(bus.heading || 0),
        });
      }
    });

    for (const [id, marker] of busMarkersRef.current.entries()) {
      if (!seenIds.has(id)) {
        marker.setMap(null);
        busMarkersRef.current.delete(id);
      }
    }

    if (validBuses.length === 1 && !selectedTripId) {
      map.panTo({ lat: Number(validBuses[0].latitude), lng: Number(validBuses[0].longitude) });
    }
  }, [mapsReady, buses, selectedTripId, onSelectBus]);

  if (!GOOGLE_MAPS_KEY || mapsError) {
    return (
      <div className="ctms-trk-map-shell">
        <div className="ctms-trk-map-fallback">
          <div className="ctms-trk-notice-warn" style={{ marginBottom: '0.85rem' }}>
            <strong>Google Maps Interactive View Not Configured:</strong>{' '}
            {mapsError ||
              'Set VITE_GOOGLE_MAPS_API_KEY in frontend/.env to enable interactive Google Maps markers and polylines. Live GPS coordinates and stop progress remain active below.'}
          </div>

          {buses.length > 0 && (
            <div style={{ display: 'grid', gap: '0.6rem', marginBottom: '0.9rem' }}>
              {buses.map((bus) => (
                <div
                  key={bus.trip_id || bus.vehicle_id}
                  onClick={() => onSelectBus && onSelectBus(bus)}
                  role={onSelectBus ? 'button' : undefined}
                  tabIndex={onSelectBus ? 0 : undefined}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.75rem',
                    borderRadius: '10px',
                    border:
                      selectedTripId === bus.trip_id
                        ? '2px solid var(--color-primary)'
                        : '1px solid var(--color-border)',
                    background: 'var(--color-white)',
                    cursor: onSelectBus ? 'pointer' : 'default',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <Bus size={20} color="#12366B" />
                    <div>
                      <strong>{bus.registration_number || bus.vehicle_name || 'Assigned Bus'}</strong>
                      <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                        {bus.latitude !== null && bus.latitude !== undefined
                          ? `GPS: ${Number(bus.latitude).toFixed(5)}, ${Number(bus.longitude).toFixed(5)}${bus.speed !== null && bus.speed !== undefined ? ` · ${bus.speed} km/h` : ''}`
                          : 'No live GPS coordinates yet'}
                      </div>
                    </div>
                  </div>
                  <TrackingStatusBadge status={bus.tracking_status} />
                </div>
              ))}
            </div>
          )}

          {stops.length > 0 && (
            <div>
              <strong style={{ fontSize: '0.85rem', color: 'var(--color-navy)', display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.5rem' }}>
                <MapPin size={15} /> Ordered Route Stops ({stops.length})
              </strong>
              <div className="ctms-trk-stops">
                {stops.map((s) => (
                  <div className="ctms-trk-stop-row" key={s.stop_id || s.id}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                      <span className="ctms-trk-stop-badge">{s.stop_sequence}</span>
                      <strong>{s.stop_name}</strong>
                    </div>
                    <small style={{ color: 'var(--color-text-muted)' }}>
                      {Number(s.latitude).toFixed(4)}, {Number(s.longitude).toFixed(4)}
                    </small>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="ctms-trk-map-shell">
      <div ref={mapElRef} className="ctms-trk-map-canvas" aria-label="Live bus tracking map" />
    </div>
  );
}
