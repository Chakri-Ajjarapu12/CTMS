import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Clock, MapPin, RefreshCw } from 'lucide-react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import EmptyState from '../../components/common/EmptyState';
import TrackingStatusBadge from '../../components/tracking/TrackingStatusBadge';
import LiveTrackingMap from '../../components/tracking/LiveTrackingMap';
import { getMyTransportLive, getMyTransportTripLive } from '../../services/trackingService';
import {
  getOrConnectTrackingSocket,
  subscribeToTripRoom,
  unsubscribeFromTripRoom,
} from '../../services/socketService';
import '../../components/tracking/tracking.css';

export default function PassengerLiveTrackingPage({ role = 'STUDENT' }) {
  const { tripId: paramTripId } = useParams();
  const baseTransportPath = role === 'STAFF' ? '/staff/transport' : '/student/transport';

  const [data, setData] = useState(null);
  const [selectedTripId, setSelectedTripId] = useState(paramTripId || '');
  const [liveUpdate, setLiveUpdate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (paramTripId) {
        const res = await getMyTransportTripLive(paramTripId);
        setData({
          allocation: {
            route_name: res.trip.route_name,
            route_code: res.trip.route_code,
            schedule_code: res.trip.schedule_code,
            boarding_stop_name: res.trip.boarding_stop_name,
            stops: res.trip.stops,
          },
          trips: [
            {
              trip_id: res.trip.id,
              trip_date: res.trip.trip_date,
              trip_status: res.trip.trip_status,
              vehicle_registration: res.trip.vehicle_registration,
              driver_name: res.trip.driver_name,
              tracking_status: res.trip.tracking_status,
              last_location_at: res.trip.last_location_at,
              current_location: res.current_location,
              eta: res.eta,
            },
          ],
        });
        setSelectedTripId(paramTripId);
      } else {
        const res = await getMyTransportLive();
        setData(res);
        setSelectedTripId(res?.trips?.[0]?.trip_id || '');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [paramTripId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!selectedTripId) return undefined;
    const socket = getOrConnectTrackingSocket();
    subscribeToTripRoom(selectedTripId);

    const onLocation = (payload) => {
      if (payload.trip_id !== selectedTripId) return;
      setLiveUpdate(payload);
    };
    const onStateChange = (payload) => {
      if (payload.trip_id !== selectedTripId) return;
      setLiveUpdate((prev) => ({ ...(prev || {}), ...payload }));
    };

    if (socket) {
      socket.on('tracking:location:update', onLocation);
      socket.on('tracking:started', onStateChange);
      socket.on('tracking:paused', onStateChange);
      socket.on('tracking:resumed', onStateChange);
      socket.on('tracking:stopped', onStateChange);
      socket.on('tracking:stale', onStateChange);
    }

    return () => {
      unsubscribeFromTripRoom(selectedTripId);
      if (socket) {
        socket.off('tracking:location:update', onLocation);
        socket.off('tracking:started', onStateChange);
        socket.off('tracking:paused', onStateChange);
        socket.off('tracking:resumed', onStateChange);
        socket.off('tracking:stopped', onStateChange);
        socket.off('tracking:stale', onStateChange);
      }
    };
  }, [selectedTripId]);

  const allocation = data?.allocation;
  const activeTrip = data?.trips?.find((t) => t.trip_id === selectedTripId) || data?.trips?.[0] || null;
  const effectiveStatus = liveUpdate?.tracking_status || activeTrip?.tracking_status || 'NOT_STARTED';
  const effectiveLocation =
    liveUpdate?.latitude !== undefined
      ? liveUpdate
      : activeTrip?.current_location;
  const effectiveEta = liveUpdate?.eta || activeTrip?.eta;
  const lastUpdatedAt = liveUpdate?.received_at || activeTrip?.last_location_at;

  const isLiveDisplayable = ['ACTIVE', 'PAUSED', 'STALE', 'CONNECTION_LOST'].includes(effectiveStatus);
  const buses =
    isLiveDisplayable && effectiveLocation?.latitude !== undefined
      ? [
          {
            trip_id: activeTrip?.trip_id,
            registration_number: activeTrip?.vehicle_registration,
            route_code: allocation?.route_code,
            tracking_status: effectiveStatus,
            latitude: effectiveLocation.latitude,
            longitude: effectiveLocation.longitude,
            speed: effectiveLocation.speed,
            heading: effectiveLocation.heading,
          },
        ]
      : [];

  return (
    <DashboardLayout>
      <section className="ctms-trk-page">
        <div className="ctms-trk-heading">
          <div>
            <h1>Live Bus Tracking ({role === 'STAFF' ? 'Staff' : 'Student'})</h1>
            <p>Track your assigned campus bus, stop route, and estimated arrival time.</p>
          </div>
          <Button size="sm" variant="outline" onClick={load}>
            <RefreshCw size={15} /> Refresh
          </Button>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading your assigned bus tracking..." />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : !allocation ? (
          <Card>
            <EmptyState
              title="No active transport allocation"
              description="You can track your assigned bus once your transport registration is approved."
              action={<Button to={`${baseTransportPath}/apply`}>Apply for Transport</Button>}
            />
          </Card>
        ) : (
          <>
            {!activeTrip || effectiveStatus === 'NOT_STARTED' ? (
              <div className="ctms-trk-notice-warn">
                <strong>Tracking Not Active Yet:</strong> Your assigned bus has not started live GPS sharing for today&apos;s trip. Check back near your scheduled departure time ({allocation.departure_time}).
              </div>
            ) : effectiveStatus === 'STALE' || effectiveStatus === 'CONNECTION_LOST' ? (
              <div className="ctms-trk-notice-warn">
                <strong>Location Update Stale / Interrupted:</strong> Last known GPS update was received at{' '}
                {lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleTimeString() : '—'}. Live movement may be delayed.
              </div>
            ) : null}

            <div className="ctms-trk-layout">
              <LiveTrackingMap
                buses={buses}
                stops={allocation.stops || []}
                selectedTripId={selectedTripId}
              />

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div className="ctms-campus-banner">
                  <img
                    src={role === 'STAFF' ? '/images/aitam-staff-transport.jpg' : '/images/aitam-student-shuttle.jpg'}
                    alt="AITAM campus bus service on live route"
                    className="ctms-campus-banner__img"
                    style={{ height: '140px' }}
                    loading="lazy"
                  />
                  <div className="ctms-campus-banner__caption">
                    <strong>{allocation.route_code} &mdash; Live Campus Bus</strong>
                    <span>{activeTrip?.vehicle_registration || 'Assigned Vehicle'}</span>
                  </div>
                </div>

                <Card>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)' }}>Assigned Service</h2>
                    <TrackingStatusBadge status={effectiveStatus} />
                  </div>
                  <dl className="ctms-trk-dl">
                    <div><dt>Route</dt><dd>{allocation.route_code} — {allocation.route_name}</dd></div>
                    <div><dt>Schedule</dt><dd>{allocation.schedule_code} ({allocation.departure_time})</dd></div>
                    <div><dt>Your Boarding Stop</dt><dd>{allocation.boarding_stop_name}</dd></div>
                    <div><dt>Vehicle</dt><dd>{activeTrip?.vehicle_registration || '—'}</dd></div>
                    <div><dt>Driver</dt><dd>{activeTrip?.driver_name || '—'}</dd></div>
                    <div><dt>Last GPS Update</dt><dd>{lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleTimeString() : 'No update yet'}</dd></div>
                  </dl>
                </Card>

                <Card>
                  <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.65rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Clock size={17} /> Estimated Arrival (ETA)
                  </h2>
                  {effectiveEta?.available && effectiveEta.target_stop_eta ? (
                    <>
                      <div className="ctms-trk-notice-ok" style={{ marginBottom: '0.65rem' }}>
                        <strong>~{effectiveEta.target_stop_eta.eta_minutes} mins</strong> to{' '}
                        <strong>{effectiveEta.target_stop_eta.stop_name}</strong> ({effectiveEta.target_stop_eta.distance_km} km away)
                      </div>
                      <small style={{ color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <MapPin size={13} /> {effectiveEta.disclaimer}
                      </small>
                    </>
                  ) : (
                    <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>
                      {effectiveEta?.reason || 'ETA unavailable — waiting for active GPS location updates.'}
                    </p>
                  )}
                </Card>
              </div>
            </div>
          </>
        )}
      </section>
    </DashboardLayout>
  );
}
