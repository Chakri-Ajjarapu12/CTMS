import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Navigation, Pause, Play, Radio, Square, Wifi, WifiOff } from 'lucide-react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import EmptyState from '../../components/common/EmptyState';
import ConfirmationDialog from '../../components/common/ConfirmationDialog';
import TrackingStatusBadge from '../../components/tracking/TrackingStatusBadge';
import LiveTrackingMap from '../../components/tracking/LiveTrackingMap';
import useDriverGpsTracking from '../../hooks/useDriverGpsTracking';
import {
  getDriverTrackingTrips,
  getTrackingSettings,
  getTripTrackingDetail,
  pauseTripTracking,
  resumeTripTracking,
  startTripTracking,
  stopTripTracking,
} from '../../services/trackingService';
import '../../components/tracking/tracking.css';

export default function DriverTrackingPage() {
  const { tripId: paramTripId } = useParams();
  const navigate = useNavigate();

  const [trips, setTrips] = useState([]);
  const [selectedTripId, setSelectedTripId] = useState(paramTripId || '');
  const [detail, setDetail] = useState(null);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [endDialogOpen, setEndDialogOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadTrips = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [tripList, cfg] = await Promise.all([
        getDriverTrackingTrips(),
        getTrackingSettings().catch(() => null),
      ]);
      setTrips(tripList || []);
      if (cfg) setSettings(cfg);
      const targetId =
        paramTripId ||
        tripList?.find((t) => t.trip_status === 'IN_PROGRESS')?.id ||
        tripList?.[0]?.id ||
        '';
      setSelectedTripId(targetId);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [paramTripId]);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  const loadTripDetail = useCallback(async (id) => {
    if (!id) {
      setDetail(null);
      return;
    }
    try {
      const data = await getTripTrackingDetail(id);
      setDetail(data);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    if (selectedTripId) {
      loadTripDetail(selectedTripId);
    }
  }, [selectedTripId, loadTripDetail]);

  const trip = detail?.trip;
  const trackingStatus = trip?.tracking_status || 'NOT_STARTED';
  const isTrackingActive = trackingStatus === 'ACTIVE';

  const {
    permissionState,
    gpsStatus,
    gpsError,
    lastPosition,
    lastSentAt,
    socketConnected,
  } = useDriverGpsTracking({
    tripId: selectedTripId,
    vehicleId: trip?.vehicle_id,
    isTrackingActive,
    updateIntervalSeconds: settings?.update_interval_seconds || 8,
    minDistanceMeters: settings?.min_distance_meters || 10,
    maxAccuracyMeters: settings?.max_accuracy_meters || 150,
  });

  const handleAction = async (fn, successMsg) => {
    if (!selectedTripId || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn(selectedTripId);
      setNotice(successMsg);
      await loadTrips();
      await loadTripDetail(selectedTripId);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleStopConfirm = async () => {
    setEndDialogOpen(false);
    await handleAction(
      (id) => stopTripTracking(id, { complete_trip: true }),
      'Trip ended and GPS location sharing stopped.'
    );
  };

  const liveBus =
    lastPosition || detail?.current_location
      ? [
          {
            trip_id: selectedTripId,
            vehicle_id: trip?.vehicle_id,
            registration_number: trip?.registration_number,
            tracking_status: trackingStatus,
            latitude: lastPosition?.latitude ?? detail?.current_location?.latitude,
            longitude: lastPosition?.longitude ?? detail?.current_location?.longitude,
            speed: lastPosition?.speed ?? detail?.current_location?.speed,
            heading: lastPosition?.heading ?? detail?.current_location?.heading,
          },
        ]
      : [];

  return (
    <DashboardLayout>
      <section className="ctms-trk-page">
        <div className="ctms-trk-heading">
          <div>
            <h1>Driver Live GPS Tracking</h1>
            <p>Share real-time bus location while operating your assigned trip.</p>
          </div>
          {trips.length > 1 && (
            <select
              aria-label="Select assigned trip"
              value={selectedTripId}
              onChange={(e) => {
                setSelectedTripId(e.target.value);
                navigate(`/driver/tracking/${e.target.value}`);
              }}
              style={{
                border: '1px solid var(--color-border)',
                borderRadius: '8px',
                padding: '0.55rem 0.75rem',
                background: 'white',
              }}
            >
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.trip_date} · {t.route_code} ({t.trip_status})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="ctms-trk-notice-warn">
          <strong>Location Permission &amp; Mobile Browser Notice:</strong> Keep this screen open and active while sharing GPS. Mobile browsers may pause or suspend location updates if the tab is backgrounded, minimized, or the screen locks.
        </div>

        {notice && <div className="ctms-trk-notice-ok" role="status">{notice}</div>}
        {error && <div className="ctms-trk-notice-err" role="alert">{error}</div>}
        {gpsError && <div className="ctms-trk-notice-err" role="alert">{gpsError}</div>}

        {loading ? (
          <LoadingSpinner label="Loading assigned trips..." />
        ) : !trips.length ? (
          <Card>
            <EmptyState
              title="No active or scheduled trips assigned"
              description="You can start live GPS tracking once an administrator assigns an active or scheduled trip to you."
              action={<Button to="/driver/trips" variant="outline">View My Trips</Button>}
            />
          </Card>
        ) : (
          trip && (
            <>
              <div className="ctms-trk-stats">
                <Card>
                  <small style={{ color: 'var(--color-text-muted)' }}>Tracking Status</small>
                  <div style={{ marginTop: '0.35rem' }}>
                    <TrackingStatusBadge status={trackingStatus} />
                  </div>
                </Card>
                <Card>
                  <small style={{ color: 'var(--color-text-muted)' }}>Browser GPS</small>
                  <div style={{ marginTop: '0.35rem', fontWeight: 700, color: 'var(--color-navy)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Radio size={16} /> {gpsStatus} ({permissionState})
                  </div>
                </Card>
                <Card>
                  <small style={{ color: 'var(--color-text-muted)' }}>Realtime Connection</small>
                  <div style={{ marginTop: '0.35rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    {socketConnected ? <Wifi size={16} color="#16A36A" /> : <WifiOff size={16} color="#E53935" />}
                    {socketConnected ? 'Socket Connected' : 'REST Fallback / Offline'}
                  </div>
                </Card>
                <Card>
                  <small style={{ color: 'var(--color-text-muted)' }}>Last Update Sent</small>
                  <div style={{ marginTop: '0.35rem', fontWeight: 700 }}>
                    {lastSentAt
                      ? new Date(lastSentAt).toLocaleTimeString()
                      : trip.last_location_at
                        ? new Date(trip.last_location_at).toLocaleTimeString()
                        : 'Not sent yet'}
                  </div>
                </Card>
              </div>

              <Card>
                <div className="ctms-trk-driver-controls">
                  {trackingStatus === 'NOT_STARTED' && (
                    <Button
                      className="ctms-trk-big-btn"
                      onClick={() =>
                        handleAction(startTripTracking, 'Trip started and live GPS tracking activated.')
                      }
                      disabled={busy}
                    >
                      <Navigation size={18} /> Start Trip &amp; Tracking
                    </Button>
                  )}

                  {trackingStatus === 'ACTIVE' && settings?.allow_driver_pause !== false && (
                    <Button
                      variant="outline"
                      className="ctms-trk-big-btn"
                      onClick={() =>
                        handleAction(
                          (id) => pauseTripTracking(id, 'Paused by driver'),
                          'Location sharing paused.'
                        )
                      }
                      disabled={busy}
                    >
                      <Pause size={18} /> Pause Tracking
                    </Button>
                  )}

                  {['PAUSED', 'STALE', 'CONNECTION_LOST'].includes(trackingStatus) && (
                    <Button
                      className="ctms-trk-big-btn"
                      onClick={() => handleAction(resumeTripTracking, 'Live GPS tracking resumed.')}
                      disabled={busy}
                    >
                      <Play size={18} /> Resume Tracking
                    </Button>
                  )}

                  {['ACTIVE', 'PAUSED', 'STALE', 'CONNECTION_LOST'].includes(trackingStatus) && (
                    <Button
                      variant="danger"
                      className="ctms-trk-big-btn"
                      onClick={() => setEndDialogOpen(true)}
                      disabled={busy}
                    >
                      <Square size={18} /> End Trip
                    </Button>
                  )}
                </div>
              </Card>

              <div className="ctms-trk-layout">
                <LiveTrackingMap
                  buses={liveBus}
                  stops={trip.stops || []}
                  selectedTripId={selectedTripId}
                />

                <Card>
                  <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                    Assigned Trip Details
                  </h2>
                  <dl className="ctms-trk-dl">
                    <div><dt>Route</dt><dd>{trip.route_code} — {trip.route_name}</dd></div>
                    <div><dt>Vehicle</dt><dd>{trip.registration_number} ({trip.vehicle_name})</dd></div>
                    <div><dt>Origin → Destination</dt><dd>{trip.starting_point} → {trip.destination}</dd></div>
                    <div><dt>Next Stop</dt><dd>{detail?.eta?.next_stop?.stop_name || trip.stops?.[0]?.stop_name || '—'}</dd></div>
                    <div><dt>Trip Status</dt><dd>{trip.trip_status}</dd></div>
                    <div><dt>Current GPS</dt><dd>{lastPosition ? `${lastPosition.latitude.toFixed(5)}, ${lastPosition.longitude.toFixed(5)}` : 'Waiting for GPS'}</dd></div>
                    <div><dt>Accuracy / Speed</dt><dd>{lastPosition?.accuracy ? `±${Math.round(lastPosition.accuracy)}m` : '—'} · {lastPosition?.speed ?? 0} km/h</dd></div>
                  </dl>
                </Card>
              </div>
            </>
          )
        )}

        <ConfirmationDialog
          open={endDialogOpen}
          title="End Trip & Stop Tracking"
          message="Are you sure you want to complete this trip and stop sharing live GPS location?"
          confirmLabel="End Trip"
          confirmVariant="danger"
          onCancel={() => setEndDialogOpen(false)}
          onConfirm={handleStopConfirm}
        />
      </section>
    </DashboardLayout>
  );
}
