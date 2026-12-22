import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, Pencil, Plus, RefreshCw, Send, XCircle } from 'lucide-react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import EmptyState from '../../components/common/EmptyState';
import ConfirmationDialog from '../../components/common/ConfirmationDialog';
import TransportStatusBadge from '../../components/transport/TransportStatusBadge';
import {
  cancelTransportApplication,
  getMyTransportApplications,
  getTransportApplication,
  submitTransportApplication,
} from '../../services/transportService';
import '../../components/transport/transport.css';

export default function TransportApplicationStatusPage({ role = 'STUDENT' }) {
  const basePath = role === 'STAFF' ? '/staff/transport' : '/student/transport';
  const location = useLocation();
  const [notice, setNotice] = useState(location.state?.notice || '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [applications, setApplications] = useState([]);
  const [selected, setSelected] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getMyTransportApplications({ limit: 20 });
      const items = data?.items || [];
      setApplications(items);
      if (items.length) {
        const full = await getTransportApplication(items[0].id);
        setSelected(full);
      } else {
        setSelected(null);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const selectApp = async (id) => {
    try {
      const full = await getTransportApplication(id);
      setSelected(full);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSubmitDraft = async (id) => {
    setError('');
    try {
      await submitTransportApplication(id, { confirmed_accuracy: true });
      setNotice('Application submitted for review.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setError('');
    try {
      await cancelTransportApplication(cancelTarget.id, 'Cancelled by applicant');
      setCancelTarget(null);
      setNotice('Application cancelled.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <DashboardLayout>
      <section className="ctms-tp-page">
        <div className="ctms-tp-heading">
          <div>
            <Link to={basePath} className="ctms-tp-back" style={{ textDecoration: 'none' }}>
              <ArrowLeft size={16} /> Back to Transport Portal
            </Link>
            <h1>Application Status &amp; Tracking</h1>
            <p>Track review progress, approval decisions, and renewal eligibility.</p>
          </div>
          <div className="ctms-tp-actions">
            <Button to={`${basePath}/apply`}>
              <Plus size={16} /> New Application
            </Button>
          </div>
        </div>

        {notice && <div className="ctms-tp-notice-ok" role="status">{notice}</div>}
        {error && <div className="ctms-tp-notice-err" role="alert">{error}</div>}

        {loading ? (
          <LoadingSpinner label="Loading your applications..." />
        ) : !applications.length ? (
          <Card>
            <EmptyState
              title="No transport applications yet"
              description="Submit a transportation registration application to select your route, boarding stop, and schedule."
              action={<Button to={`${basePath}/apply`}>Apply for Transport</Button>}
            />
          </Card>
        ) : (
          <div className="ctms-tp-details-grid">
            <Card>
              <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                My Applications ({applications.length})
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {applications.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectApp(item.id)}
                    style={{
                      textAlign: 'left',
                      padding: '0.85rem',
                      borderRadius: '10px',
                      border:
                        selected?.id === item.id
                          ? '2px solid var(--color-primary)'
                          : '1px solid var(--color-border-subtle)',
                      background: selected?.id === item.id ? 'var(--color-light-blue)' : 'var(--color-white)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <strong style={{ color: 'var(--color-navy)' }}>{item.application_number}</strong>
                      <TransportStatusBadge status={item.status} />
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginTop: '0.3rem' }}>
                      {item.route_code} — {item.route_name} · {item.academic_period} ({item.application_type})
                    </div>
                  </button>
                ))}
              </div>
            </Card>

            {selected && (
              <Card>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '0.85rem', flexWrap: 'wrap' }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--color-navy)' }}>
                      {selected.application_number}
                    </h2>
                    <small style={{ color: 'var(--color-text-muted)' }}>
                      {selected.application_type} · {selected.academic_period}
                    </small>
                  </div>
                  <TransportStatusBadge status={selected.status} />
                </div>

                {selected.status === 'REJECTED' && selected.rejection_reason && (
                  <div className="ctms-tp-notice-err" style={{ marginBottom: '0.85rem' }}>
                    <strong>Rejection Reason:</strong> {selected.rejection_reason}
                  </div>
                )}

                {selected.status === 'WAITLISTED' && (
                  <div className="ctms-tp-notice-warn" style={{ marginBottom: '0.85rem' }}>
                    <strong>Waitlisted (Position #{selected.waitlist_position || '—'}):</strong>{' '}
                    {selected.waitlist_note || 'Your application is queued for seat availability.'}
                  </div>
                )}

                {selected.info_request_note && ['SUBMITTED', 'UNDER_REVIEW'].includes(selected.status) && (
                  <div className="ctms-tp-notice-warn" style={{ marginBottom: '0.85rem' }}>
                    <strong>Administrator Requested Information:</strong> {selected.info_request_note}
                  </div>
                )}

                <dl className="ctms-tp-dl" style={{ marginBottom: '1rem' }}>
                  <div><dt>Route</dt><dd>{selected.route_code} — {selected.route_name}</dd></div>
                  <div><dt>Boarding Stop</dt><dd>{selected.boarding_stop_name}</dd></div>
                  <div><dt>Drop-off Stop</dt><dd>{selected.dropoff_stop_name || 'Campus Destination'}</dd></div>
                  <div><dt>Schedule</dt><dd>{selected.schedule_code} ({selected.departure_time})</dd></div>
                  <div><dt>Transport Period</dt><dd>{selected.transport_start_date} to {selected.transport_end_date}</dd></div>
                  <div><dt>Emergency Contact</dt><dd>{selected.emergency_contact_name} ({selected.emergency_contact_relationship}) · {selected.emergency_contact_phone}</dd></div>
                  {selected.pass_number && (
                    <div><dt>Issued Pass</dt><dd>{selected.pass_number} (Seat #{selected.seat_number || '—'})</dd></div>
                  )}
                </dl>

                <div className="ctms-tp-actions" style={{ marginBottom: '1rem' }}>
                  {selected.status === 'DRAFT' && (
                    <>
                      <Button to={`${basePath}/apply?draft=${selected.id}`} size="sm" variant="outline">
                        <Pencil size={15} /> Edit Draft
                      </Button>
                      <Button size="sm" onClick={() => handleSubmitDraft(selected.id)}>
                        <Send size={15} /> Submit Application
                      </Button>
                    </>
                  )}
                  {selected.info_request_note && ['SUBMITTED', 'UNDER_REVIEW'].includes(selected.status) && (
                    <Button to={`${basePath}/apply?draft=${selected.id}`} size="sm" variant="outline">
                      <Pencil size={15} /> Update Requested Info
                    </Button>
                  )}
                  {['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'WAITLISTED'].includes(selected.status) && (
                    <Button size="sm" variant="outline" onClick={() => setCancelTarget(selected)}>
                      <XCircle size={15} /> Cancel
                    </Button>
                  )}
                  {selected.status === 'APPROVED' && (
                    <>
                      <Button to={`${basePath}/pass`} size="sm">
                        View Digital Pass
                      </Button>
                      <Button to={`${basePath}/apply?renew=${selected.id}`} size="sm" variant="outline">
                        <RefreshCw size={15} /> Apply for Renewal
                      </Button>
                    </>
                  )}
                </div>

                {selected.history?.length > 0 && (
                  <div>
                    <h3 style={{ fontSize: '0.92rem', color: 'var(--color-navy)', marginBottom: '0.5rem' }}>
                      Decision &amp; Status History
                    </h3>
                    <div className="ctms-timeline">
                      {selected.history.map((h) => (
                        <div className="ctms-timeline-item" key={h.id}>
                          <strong style={{ fontSize: '0.84rem' }}>{h.to_status}</strong>{' '}
                          <small>
                            ({h.action}) · {new Date(h.created_at).toLocaleString()}
                          </small>
                          {h.notes && <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem' }}>{h.notes}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            )}
          </div>
        )}

        <ConfirmationDialog
          open={Boolean(cancelTarget)}
          title="Cancel Transport Application"
          message={`Are you sure you want to cancel application ${cancelTarget?.application_number}?`}
          confirmLabel="Cancel Application"
          confirmVariant="danger"
          onCancel={() => setCancelTarget(null)}
          onConfirm={handleCancel}
        />
      </section>
    </DashboardLayout>
  );
}
