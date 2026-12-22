import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, ShieldCheck, User } from 'lucide-react';
import Badge from '../../components/common/Badge';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import { useAuth } from '../../hooks/useAuth';
import VehicleOverview from '../../components/dashboard/VehicleOverview';
import TransportStatusBadge from '../../components/transport/TransportStatusBadge';
import { getVehicleStats } from '../../services/vehicleService';
import { getDriverStats } from '../../services/driverService';
import { getRouteStats } from '../../services/routeService';
import { getScheduleStats } from '../../services/scheduleService';
import { getTransportDashboardSummary } from '../../services/transportService';
import { getTrackingDashboardSummary } from '../../services/trackingService';
import { getOperationsDashboardSummary } from '../../services/operationsService';
import TrackingStatusBadge from '../../components/tracking/TrackingStatusBadge';

const ROLE_LABELS = {
  ADMIN: 'Administrator Dashboard',
  STUDENT: 'Student Dashboard',
  DRIVER: 'Driver Dashboard',
  STAFF: 'Faculty & Staff Dashboard',
};

/**
 * Role-protected dashboard integrating fleet, driver, route, schedule,
 * and transportation registration & pass summaries from live APIs.
 */
export function RoleDashboardPlaceholder({ expectedRole }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [vehicleStats, setVehicleStats] = useState(null);
  const [driverStats, setDriverStats] = useState(null);
  const [routeStats, setRouteStats] = useState(null);
  const [scheduleStats, setScheduleStats] = useState(null);
  const [transportSummary, setTransportSummary] = useState(null);
  const [trackingSummary, setTrackingSummary] = useState(null);
  const [opsSummary, setOpsSummary] = useState(null);

  useEffect(() => {
    let active = true;
    if (expectedRole === 'ADMIN') {
      getVehicleStats().then((stats) => { if (active) setVehicleStats(stats); }).catch(() => {});
      getDriverStats(30).then((stats) => { if (active) setDriverStats(stats); }).catch(() => {});
      getRouteStats().then((stats) => { if (active) setRouteStats(stats); }).catch(() => {});
      getScheduleStats().then((stats) => { if (active) setScheduleStats(stats); }).catch(() => {});
    }
    if (['ADMIN', 'STUDENT', 'STAFF'].includes(expectedRole)) {
      getTransportDashboardSummary().then((data) => { if (active) setTransportSummary(data); }).catch(() => {});
      getTrackingDashboardSummary().then((data) => { if (active) setTrackingSummary(data); }).catch(() => {});
      getOperationsDashboardSummary().then((data) => { if (active) setOpsSummary(data); }).catch(() => {});
    }
    return () => { active = false; };
  }, [expectedRole]);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const baseTransportPath = expectedRole === 'STAFF' ? '/staff/transport' : '/student/transport';
  const latestApp = transportSummary?.latest_application;
  const activeAlloc = transportSummary?.active_allocation;
  const latestPass = transportSummary?.latest_pass;

  return (
    <section className="container" style={{ paddingBlock: '3rem' }}>
      <Card padding="spacious" style={{ maxWidth: '920px', marginInline: 'auto' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            marginBottom: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '48px',
                height: '48px',
                borderRadius: '12px',
                backgroundColor: 'var(--color-light-blue)',
                color: 'var(--color-primary)',
              }}
              aria-hidden="true"
            >
              <ShieldCheck size={24} />
            </span>
            <div>
              <Badge tone="success">{expectedRole} ACCESS GRANTED</Badge>
              <h1 style={{ fontSize: '1.5rem', marginTop: '0.35rem' }}>
                {ROLE_LABELS[expectedRole] || 'CTMS Dashboard'}
              </h1>
            </div>
          </div>

          <Button variant="outline" size="sm" onClick={handleLogout}>
            <LogOut size={16} aria-hidden="true" />
            Sign Out
          </Button>
        </div>

        <Card tinted padding="default">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              marginBottom: '0.75rem',
              fontWeight: 700,
              color: 'var(--color-navy)',
            }}
          >
            <User size={18} aria-hidden="true" />
            <span>Authenticated Session Summary</span>
          </div>
          <dl
            style={{
              margin: 0,
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '0.75rem',
              fontSize: '0.9rem',
            }}
          >
            <div>
              <dt style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Name</dt>
              <dd style={{ margin: 0, fontWeight: 600 }}>{user?.full_name}</dd>
            </div>
            <div>
              <dt style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Email</dt>
              <dd style={{ margin: 0, fontWeight: 600, wordBreak: 'break-all' }}>{user?.email}</dd>
            </div>
            <div>
              <dt style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>Role</dt>
              <dd style={{ margin: 0, fontWeight: 600 }}>{user?.role}</dd>
            </div>
            <div>
              <dt style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>
                Email Verified
              </dt>
              <dd style={{ margin: 0, fontWeight: 600 }}>{user?.is_verified ? 'Yes' : 'Pending'}</dd>
            </div>
          </dl>
        </Card>

        {expectedRole === 'ADMIN' && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem', marginTop: '1.5rem' }}>
              <div className="ctms-campus-banner">
                <img
                  src="/images/aitam-campus-buses.jpg"
                  alt="AITAM campus main building and institutional buses"
                  className="ctms-campus-banner__img"
                  loading="lazy"
                />
                <div className="ctms-campus-banner__caption">
                  <strong>AITAM Campus Fleet</strong>
                  <span>Daily route dispatch &amp; stop management</span>
                </div>
              </div>
              <div className="ctms-campus-banner">
                <img
                  src="/images/aitam-staff-transport.jpg"
                  alt="AITAM staff and institutional campus shuttle fleet"
                  className="ctms-campus-banner__img"
                  loading="lazy"
                />
                <div className="ctms-campus-banner__caption">
                  <strong>Institutional Transport Readiness</strong>
                  <span>Bus, shuttle &amp; staff vehicle operations</span>
                </div>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem', marginTop: '1rem' }}>
            <VehicleOverview
              title="Fleet Overview"
              counts={{
                available: vehicleStats?.available ?? 0,
                onTrip: vehicleStats?.on_trip ?? 0,
                maintenance: vehicleStats?.maintenance ?? 0,
              }}
            />
            <Card>
              <h2 style={{ fontSize: '1.125rem', marginBottom: '0.75rem' }}>Vehicle Quick Action</h2>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
                Review fleet availability, registration details and maintenance schedules.
              </p>
              <Button to="/admin/vehicles" variant="primary" size="sm">Manage Vehicles</Button>
            </Card>
            <Card>
              <h2 style={{ fontSize: '1.125rem', marginBottom: '0.75rem' }}>Driver Overview</h2>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '0.75rem' }}>
                {driverStats?.total ?? 0} total · {driverStats?.active ?? 0} active · {driverStats?.available ?? 0} available
              </p>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
                License alerts: {(driverStats?.expired_licenses ?? 0) + (driverStats?.expiring_licenses ?? 0)}
              </p>
              <Button to="/admin/drivers" variant="primary" size="sm">Manage Drivers</Button>
            </Card>
            <Card>
              <h2 style={{ fontSize: '1.125rem', marginBottom: '0.75rem' }}>Route Overview</h2>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '0.75rem' }}>
                {routeStats?.total ?? 0} routes · {routeStats?.active ?? 0} active
              </p>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
                {routeStats?.total_stops ?? 0} bus stops
              </p>
              <Button to="/admin/routes" variant="primary" size="sm">Manage Routes</Button>
            </Card>
            <Card>
              <h2 style={{ fontSize: '1.125rem', marginBottom: '0.75rem' }}>Schedule Overview</h2>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '0.75rem' }}>
                {scheduleStats?.total ?? 0} total · {scheduleStats?.active ?? 0} active
              </p>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
                {scheduleStats?.published ?? 0} published · {scheduleStats?.today_trips ?? 0} trips today
              </p>
              <Button to="/admin/schedules" variant="primary" size="sm">Manage Schedules</Button>
            </Card>
            <Card>
              <h2 style={{ fontSize: '1.125rem', marginBottom: '0.75rem' }}>Applications &amp; Passes</h2>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '0.45rem' }}>
                {transportSummary?.total_applications ?? 0} applications · {transportSummary?.pending_applications ?? 0} pending · {transportSummary?.approved_applications ?? 0} approved · {transportSummary?.rejected_applications ?? 0} rejected
              </p>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
                {transportSummary?.active_passengers ?? 0} active passengers · {transportSummary?.active_passes ?? 0} active passes · {transportSummary?.pending_change_requests ?? 0} change requests
              </p>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <Button to="/admin/transport-applications" variant="primary" size="sm">Applications</Button>
                <Button to="/admin/passengers" variant="outline" size="sm">Passengers</Button>
                <Button to="/admin/transport-passes/verify" variant="outline" size="sm">Verify Pass</Button>
              </div>
            </Card>
            <Card>
              <h2 style={{ fontSize: '1.125rem', marginBottom: '0.75rem' }}>Live GPS Tracking</h2>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '0.45rem' }}>
                {trackingSummary?.active_tracked_buses ?? 0} active tracked · {trackingSummary?.active_trips ?? 0} active trips
              </p>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
                {trackingSummary?.stale_sessions ?? 0} stale · {trackingSummary?.vehicles_without_recent_updates ?? 0} missing updates · {trackingSummary?.interruptions_today ?? 0} interruptions
              </p>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <Button to="/admin/live-tracking" variant="primary" size="sm">Live Fleet Map</Button>
                <Button to="/admin/tracking-history" variant="outline" size="sm">History</Button>
              </div>
            </Card>
            <Card>
              <h2 style={{ fontSize: '1.125rem', marginBottom: '0.75rem' }}>Attendance &amp; Incidents</h2>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '0.45rem' }}>
                {opsSummary?.todays_trips ?? 0} today&apos;s trips · {opsSummary?.boarded_today ?? 0} boarded · {opsSummary?.missed_pickups_today ?? 0} missed pickups
              </p>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
                {opsSummary?.unresolved_issues ?? 0} unresolved issues ({opsSummary?.critical_issues ?? 0} critical) · {opsSummary?.unread_notifications ?? 0} unread alerts
              </p>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <Button to="/admin/attendance" variant="primary" size="sm">Attendance &amp; Issues</Button>
                <Button to="/admin/notifications/announcements" variant="outline" size="sm">Announcements</Button>
              </div>
            </Card>
          </div>
          </>
        )}

        {(expectedRole === 'STUDENT' || expectedRole === 'STAFF') && (
          <>
            <div className="ctms-campus-banner" style={{ marginTop: '1.5rem' }}>
              <img
                src={expectedRole === 'STAFF' ? '/images/aitam-staff-transport.jpg' : '/images/aitam-student-shuttle.jpg'}
                alt={
                  expectedRole === 'STAFF'
                    ? 'AITAM faculty and staff college shuttle vehicle outside campus block'
                    : 'AITAM college bus arriving at shaded student campus bus shelter'
                }
                className="ctms-campus-banner__img"
                loading="lazy"
              />
              <div className="ctms-campus-banner__caption">
                <strong>
                  {expectedRole === 'STAFF' ? 'AITAM Staff & Faculty Transport' : 'AITAM Campus Bus Service'}
                </strong>
                <span>Verified pass, live GPS tracking &amp; route schedules</span>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem', marginTop: '1rem' }}>
            <Card>
              <h2 style={{ fontSize: '1.125rem', marginBottom: '0.75rem' }}>Transport Registration</h2>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}>
                Application Status:{' '}
                {latestApp ? <TransportStatusBadge status={latestApp.status} /> : 'Not Applied'}
              </p>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}>
                Route: <strong>{activeAlloc?.route_name || latestApp?.route_name || '—'}</strong>
              </p>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
                Boarding Stop: <strong>{activeAlloc?.boarding_stop_name || latestApp?.boarding_stop_name || '—'}</strong>
              </p>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <Button to={baseTransportPath} variant="primary" size="sm">Transport Portal</Button>
                <Button to={`${baseTransportPath}/apply`} variant="outline" size="sm">Apply / Renew</Button>
              </div>
            </Card>
            <Card>
              <h2 style={{ fontSize: '1.125rem', marginBottom: '0.75rem' }}>Digital Pass &amp; Live Bus</h2>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}>
                Pass Status:{' '}
                {latestPass ? <TransportStatusBadge status={latestPass.status} /> : 'Not Issued'}
                {latestPass?.valid_until ? ` (Exp: ${latestPass.valid_until})` : ''}
              </p>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}>
                Tracking:{' '}
                {trackingSummary?.upcoming_trip ? (
                  <TrackingStatusBadge status={trackingSummary.upcoming_trip.tracking_status} />
                ) : (
                  'No active trip'
                )}
              </p>
              <p style={{ color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
                {trackingSummary?.upcoming_trip?.eta?.available && trackingSummary.upcoming_trip.eta.target_stop_eta
                  ? `ETA: ~${trackingSummary.upcoming_trip.eta.target_stop_eta.eta_minutes} mins to ${trackingSummary.upcoming_trip.eta.target_stop_eta.stop_name}`
                  : trackingSummary?.upcoming_trip?.last_location_at
                    ? `Last update: ${new Date(trackingSummary.upcoming_trip.last_location_at).toLocaleTimeString()}`
                    : 'Waiting for live GPS signal'}
              </p>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <Button to={expectedRole === 'STAFF' ? '/staff/live-tracking' : '/student/live-tracking'} variant="primary" size="sm">
                  Live Bus Tracking
                </Button>
                <Button to={expectedRole === 'STAFF' ? '/staff/attendance' : '/student/attendance'} variant="outline" size="sm">
                  My Attendance
                </Button>
                <Button to={expectedRole === 'STAFF' ? '/staff/notifications' : '/student/notifications'} variant="outline" size="sm">
                  Alerts ({opsSummary?.unread_notifications ?? 0})
                </Button>
              </div>
            </Card>
          </div>
          </>
        )}
      </Card>
    </section>
  );
}

export default RoleDashboardPlaceholder;
