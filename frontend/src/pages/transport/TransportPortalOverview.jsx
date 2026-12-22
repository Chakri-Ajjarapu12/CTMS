import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bus,
  ClipboardList,
  History,
  QrCode,
  RefreshCw,
  Repeat,
} from 'lucide-react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import TransportStatusBadge from '../../components/transport/TransportStatusBadge';
import { getTransportDashboardSummary } from '../../services/transportService';
import '../../components/transport/transport.css';

export default function TransportPortalOverview({ role = 'STUDENT' }) {
  const basePath = role === 'STAFF' ? '/staff/transport' : '/student/transport';
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    getTransportDashboardSummary()
      .then(setSummary)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const app = summary?.latest_application;
  const alloc = summary?.active_allocation;
  const pass = summary?.latest_pass;

  return (
    <DashboardLayout unreadNotifications={summary?.unread_notifications || 0}>
      <section className="ctms-tp-page">
        <div className="ctms-tp-heading">
          <div>
            <h1>{role === 'STAFF' ? 'Staff' : 'Student'} Transportation Portal</h1>
            <p>Apply for campus bus transport, track approvals, and manage your digital pass.</p>
          </div>
          <div className="ctms-tp-actions">
            <Button to={`${basePath}/apply`}>
              <ClipboardList size={16} aria-hidden="true" />
              Apply for Transport
            </Button>
            <Button to={`${basePath}/pass`} variant="outline">
              <QrCode size={16} aria-hidden="true" />
              My Transport Pass
            </Button>
          </div>
        </div>

        <div className="ctms-campus-banner">
          <img
            src={role === 'STAFF' ? '/images/aitam-staff-transport.jpg' : '/images/aitam-student-shuttle.jpg'}
            alt={
              role === 'STAFF'
                ? 'AITAM faculty and staff transport vehicle'
                : 'AITAM college bus at campus stop'
            }
            className="ctms-campus-banner__img"
            loading="lazy"
          />
          <div className="ctms-campus-banner__caption">
            <strong>{role === 'STAFF' ? 'AITAM Institutional Staff Transport' : 'AITAM Student Bus Network'}</strong>
            <span>Digital passes &amp; verified campus routes</span>
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading your transport overview..." />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : (
          <>
            <div className="ctms-tp-stats">
              <Card>
                <div className="ctms-tp-stat-card">
                  <span className="ctms-tp-stat-icon"><ClipboardList size={19} /></span>
                  <div>
                    <strong>{app ? <TransportStatusBadge status={app.status} /> : 'None'}</strong>
                    <small>Application Status</small>
                  </div>
                </div>
              </Card>
              <Card>
                <div className="ctms-tp-stat-card">
                  <span className="ctms-tp-stat-icon"><Bus size={19} /></span>
                  <div>
                    <strong>{alloc ? alloc.route_code : app?.route_code || '—'}</strong>
                    <small>Assigned Route</small>
                  </div>
                </div>
              </Card>
              <Card>
                <div className="ctms-tp-stat-card">
                  <span className="ctms-tp-stat-icon"><QrCode size={19} /></span>
                  <div>
                    <strong>{pass ? <TransportStatusBadge status={pass.status} /> : 'Not Issued'}</strong>
                    <small>Transport Pass</small>
                  </div>
                </div>
              </Card>
              <Card>
                <div className="ctms-tp-stat-card">
                  <span className="ctms-tp-stat-icon"><RefreshCw size={19} /></span>
                  <div>
                    <strong>{pass?.valid_until || '—'}</strong>
                    <small>Pass Expiry Date</small>
                  </div>
                </div>
              </Card>
            </div>

            <div className="ctms-tp-details-grid">
              <Card>
                <h2 style={{ fontSize: '1.1rem', color: 'var(--color-navy)', marginBottom: '0.8rem' }}>
                  Current Allocation &amp; Route
                </h2>
                {alloc ? (
                  <dl className="ctms-tp-dl">
                    <div><dt>Passenger ID</dt><dd>{alloc.passenger_code}</dd></div>
                    <div><dt>Route</dt><dd>{alloc.route_code} — {alloc.route_name}</dd></div>
                    <div><dt>Boarding Stop</dt><dd>{alloc.boarding_stop_name}</dd></div>
                    <div><dt>Drop-off Stop</dt><dd>{alloc.dropoff_stop_name || 'Campus Destination'}</dd></div>
                    <div><dt>Schedule</dt><dd>{alloc.schedule_code} ({alloc.departure_time})</dd></div>
                    <div><dt>Seat / Vehicle</dt><dd>Seat #{alloc.seat_number || '—'} · {alloc.vehicle_registration}</dd></div>
                    <div><dt>Valid Period</dt><dd>{alloc.transport_start_date} to {alloc.transport_end_date}</dd></div>
                  </dl>
                ) : (
                  <p style={{ color: 'var(--color-text-muted)' }}>
                    You do not have an active passenger allocation yet. Submit a transport application to get started.
                  </p>
                )}
              </Card>

              <Card>
                <h2 style={{ fontSize: '1.1rem', color: 'var(--color-navy)', marginBottom: '0.8rem' }}>
                  Quick Actions
                </h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  <Button to={`${basePath}/application`} variant="outline" fullWidth>
                    <ClipboardList size={16} /> Track Application Status
                    <ArrowRight size={15} style={{ marginLeft: 'auto' }} />
                  </Button>
                  <Button to={`${basePath}/pass`} variant="outline" fullWidth>
                    <QrCode size={16} /> View &amp; Download Digital Pass
                    <ArrowRight size={15} style={{ marginLeft: 'auto' }} />
                  </Button>
                  <Button to={`${basePath}/change-request`} variant="outline" fullWidth>
                    <Repeat size={16} /> Request Route or Stop Change
                    <ArrowRight size={15} style={{ marginLeft: 'auto' }} />
                  </Button>
                  {app?.status === 'APPROVED' && (
                    <Button to={`${basePath}/apply?renew=${app.id}`} variant="outline" fullWidth>
                      <RefreshCw size={16} /> Apply for Transport Renewal
                      <ArrowRight size={15} style={{ marginLeft: 'auto' }} />
                    </Button>
                  )}
                  <Button to={`${basePath}/history`} variant="outline" fullWidth>
                    <History size={16} /> View Transport History
                    <ArrowRight size={15} style={{ marginLeft: 'auto' }} />
                  </Button>
                </div>
              </Card>
            </div>
          </>
        )}
      </section>
    </DashboardLayout>
  );
}
