import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { History, RefreshCw, Settings } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import TrackingStatusBadge from '../../../components/tracking/TrackingStatusBadge';
import LiveTrackingMap from '../../../components/tracking/LiveTrackingMap';
import { getAdminLiveTracking, getTripTrackingDetail } from '../../../services/trackingService';
import { getOrConnectTrackingSocket } from '../../../services/socketService';
import '../../../components/tracking/tracking.css';

export default function AdminLiveTrackingPage() {
  const { tripId: paramTripId } = useParams();
  const [buses, setBuses] = useState([]);
  const [selectedTripId, setSelectedTripId] = useState(paramTripId || '');
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [filters, setFilters] = useState({ route_id: '', trip_status: '', tracking_status: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLive = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getAdminLiveTracking(filters);
      const items = data?.items || [];
      setBuses(items);
      if (!selectedTripId && items.length) {
        setSelectedTripId(items[0].trip_id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters, selectedTripId]);

  useEffect(() => {
    loadLive();
  }, [loadLive]);

  useEffect(() => {
    if (!selectedTripId) {
      setSelectedDetail(null);
      return;
    }
    getTripTrackingDetail(selectedTripId)
      .then(setSelectedDetail)
      .catch(() => {});
  }, [selectedTripId]);

  // Real-time Socket.IO incremental marker updates in admin:tracking room
  useEffect(() => {
    const socket = getOrConnectTrackingSocket();
    if (!socket) return undefined;

    const handleLocationUpdate = (payload) => {
      setBuses((prev) => {
        const idx = prev.findIndex((b) => b.trip_id === payload.trip_id);
        if (idx === -1) return prev;
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          latitude: payload.latitude,
          longitude: payload.longitude,
          accuracy: payload.accuracy,
          speed: payload.speed,
          heading: payload.heading,
          received_at: payload.received_at,
          last_location_at: payload.received_at,
          tracking_status: payload.tracking_status || 'ACTIVE',
        };
        return next;
      });
    };

    const handleStatusEvent = (payload) => {
      setBuses((prev) =>
        prev.map((b) =>
          b.trip_id === payload.trip_id
            ? { ...b, tracking_status: payload.tracking_status || b.tracking_status }
            : b
        )
      );
    };

    socket.on('tracking:location:update', handleLocationUpdate);
    socket.on('tracking:started', handleStatusEvent);
    socket.on('tracking:paused', handleStatusEvent);
    socket.on('tracking:resumed', handleStatusEvent);
    socket.on('tracking:stopped', handleStatusEvent);
    socket.on('tracking:stale', handleStatusEvent);

    return () => {
      socket.off('tracking:location:update', handleLocationUpdate);
      socket.off('tracking:started', handleStatusEvent);
      socket.off('tracking:paused', handleStatusEvent);
      socket.off('tracking:resumed', handleStatusEvent);
      socket.off('tracking:stopped', handleStatusEvent);
      socket.off('tracking:stale', handleStatusEvent);
    };
  }, []);

  const selectedBus = useMemo(
    () => buses.find((b) => b.trip_id === selectedTripId) || null,
    [buses, selectedTripId]
  );

  const uniqueRoutes = useMemo(() => {
    const map = new Map();
    buses.forEach((b) => map.set(b.route_id, `${b.route_code} — ${b.route_name}`));
    return Array.from(map.entries());
  }, [buses]);

  return (
    <DashboardLayout>
      <section className="ctms-trk-page">
        <div className="ctms-trk-heading">
          <div>
            <h1>Live Fleet Monitoring</h1>
            <p>Real-time Google Maps telemetry, stale GPS detection, and active trip oversight.</p>
          </div>
          <div className="ctms-trk-actions">
            <Button to="/admin/tracking-history" variant="outline" size="sm">
              <History size={15} /> Tracking History
            </Button>
            <Button to="/admin/tracking-settings" variant="outline" size="sm">
              <Settings size={15} /> GPS Settings
            </Button>
            <Button size="sm" variant="outline" onClick={loadLive}>
              <RefreshCw size={15} /> Refresh
            </Button>
          </div>
        </div>

        <Card>
          <div className="ctms-trk-filters">
            <select
              value={filters.route_id}
              onChange={(e) => setFilters((p) => ({ ...p, route_id: e.target.value }))}
            >
              <option value="">All Routes</option>
              {uniqueRoutes.map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
            <select
              value={filters.trip_status}
              onChange={(e) => setFilters((p) => ({ ...p, trip_status: e.target.value }))}
            >
              <option value="">All Trip Statuses</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="DELAYED">Delayed</option>
              <option value="SCHEDULED">Scheduled</option>
            </select>
            <select
              value={filters.tracking_status}
              onChange={(e) => setFilters((p) => ({ ...p, tracking_status: e.target.value }))}
            >
              <option value="">All Tracking Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="PAUSED">Paused</option>
              <option value="STALE">Stale</option>
              <option value="CONNECTION_LOST">Connection Lost</option>
              <option value="NOT_STARTED">Not Started</option>
            </select>
          </div>
        </Card>

        {error && <ErrorState message={error} onRetry={loadLive} />}

        {loading ? (
          <LoadingSpinner label="Loading live buses..." />
        ) : (
          <div className="ctms-trk-layout">
            <LiveTrackingMap
              buses={buses}
              stops={selectedDetail?.trip?.stops || []}
              selectedTripId={selectedTripId}
              onSelectBus={(bus) => setSelectedTripId(bus.trip_id)}
            />

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="ctms-campus-banner">
                <img
                  src="/images/aitam-campus-buses.jpg"
                  alt="AITAM campus transit buses monitored on fleet map"
                  className="ctms-campus-banner__img"
                  style={{ height: '135px' }}
                  loading="lazy"
                />
                <div className="ctms-campus-banner__caption">
                  <strong>AITAM Fleet Telemetry</strong>
                  <span>{buses.length} trackable trip(s)</span>
                </div>
              </div>

              <Card>
                <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                  Active &amp; Trackable Trips ({buses.length})
                </h2>
                <div className="ctms-trk-bus-list">
                  {buses.length ? (
                    buses.map((b) => (
                      <button
                        key={b.trip_id}
                        type="button"
                        onClick={() => setSelectedTripId(b.trip_id)}
                        className={`ctms-trk-bus-item${
                          selectedTripId === b.trip_id ? ' ctms-trk-bus-item--selected' : ''
                        }`}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                          <strong>{b.registration_number}</strong>
                          <TrackingStatusBadge status={b.tracking_status} />
                        </div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginTop: '0.25rem' }}>
                          {b.route_code} — {b.route_name} · {b.driver_name}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                          {b.last_location_at
                            ? `Updated ${new Date(b.last_location_at).toLocaleTimeString()}${b.speed !== null ? ` · ${b.speed} km/h` : ''}`
                            : 'No GPS update yet'}
                        </div>
                      </button>
                    ))
                  ) : (
                    <p style={{ color: 'var(--color-text-muted)' }}>No trackable buses match current filters.</p>
                  )}
                </div>
              </Card>

              {selectedBus && (
                <Card>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)' }}>Selected Bus Detail</h2>
                    <TrackingStatusBadge status={selectedBus.tracking_status} />
                  </div>
                  <dl className="ctms-trk-dl">
                    <div><dt>Vehicle</dt><dd>{selectedBus.registration_number} ({selectedBus.vehicle_name})</dd></div>
                    <div><dt>Driver</dt><dd>{selectedBus.driver_name} ({selectedBus.driver_employee_id || '—'})</dd></div>
                    <div><dt>Route</dt><dd>{selectedBus.route_code} — {selectedBus.route_name}</dd></div>
                    <div><dt>Coordinates</dt><dd>{selectedBus.latitude !== null ? `${selectedBus.latitude.toFixed(5)}, ${selectedBus.longitude.toFixed(5)}` : '—'}</dd></div>
                    <div><dt>Accuracy / Speed</dt><dd>{selectedBus.accuracy ? `±${Math.round(selectedBus.accuracy)}m` : '—'} · {selectedBus.speed ?? '—'} km/h</dd></div>
                    <div><dt>Last Update</dt><dd>{selectedBus.last_location_at ? new Date(selectedBus.last_location_at).toLocaleString() : '—'}</dd></div>
                    <div><dt>Progress / Interruptions</dt><dd>{selectedDetail?.eta?.progress_percent ? `${selectedDetail.eta.progress_percent}%` : '—'} · {selectedBus.interruption_count || 0} interrupts</dd></div>
                  </dl>
                </Card>
              )}
            </div>
          </div>
        )}
      </section>
    </DashboardLayout>
  );
}
