import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock, HelpCircle, XCircle } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import ConfirmationDialog from '../../../components/common/ConfirmationDialog';
import TransportStatusBadge from '../../../components/transport/TransportStatusBadge';
import {
  approveAdminApplication,
  getAdminApplication,
  markApplicationUnderReview,
  rejectAdminApplication,
  requestApplicationInfo,
  waitlistAdminApplication,
} from '../../../services/transportService';
import '../../../components/transport/transport.css';

export default function AdminApplicationDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [app, setApp] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState(null); // 'approve' | 'reject' | 'waitlist' | 'info'
  const [processing, setProcessing] = useState(false);

  const [adminNotes, setAdminNotes] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [waitlistNote, setWaitlistNote] = useState('');
  const [waitlistPosition, setWaitlistPosition] = useState('');
  const [infoNote, setInfoNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getAdminApplication(id);
      setApp(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleUnderReview = async () => {
    setError('');
    setNotice('');
    try {
      const updated = await markApplicationUnderReview(id, adminNotes);
      setApp(updated);
      setNotice('Application marked as UNDER_REVIEW.');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleConfirmDialog = async () => {
    if (processing) return;
    setProcessing(true);
    setError('');
    setNotice('');
    try {
      let updated;
      if (dialog === 'approve') {
        updated = await approveAdminApplication(id, adminNotes);
        setNotice('Application approved, seat allocated, and transport pass issued.');
      } else if (dialog === 'reject') {
        updated = await rejectAdminApplication(id, {
          rejection_reason: rejectionReason,
          admin_notes: adminNotes,
        });
        setNotice('Application rejected and applicant notified.');
      } else if (dialog === 'waitlist') {
        updated = await waitlistAdminApplication(id, {
          waitlist_note: waitlistNote,
          waitlist_position: waitlistPosition ? Number(waitlistPosition) : undefined,
          admin_notes: adminNotes,
        });
        setNotice('Application placed on waitlist.');
      } else if (dialog === 'info') {
        updated = await requestApplicationInfo(id, infoNote);
        setNotice('Additional information request sent to applicant.');
      }
      setApp(updated);
      setDialog(null);
    } catch (err) {
      setError(err.errors?.length ? err.errors.map((e) => e.message).join(' ') : err.message);
      setDialog(null);
    } finally {
      setProcessing(false);
    }
  };

  const canAct = app && ['SUBMITTED', 'UNDER_REVIEW', 'WAITLISTED'].includes(app.status);
  const cap = app?.capacity_summary || {};
  const capacityReached = cap.available_seats !== undefined && cap.available_seats <= 0;

  return (
    <DashboardLayout>
      <section className="ctms-tp-page">
        {loading ? (
          <LoadingSpinner label="Loading application details..." />
        ) : error && !app ? (
          <ErrorState message={error} onRetry={load} />
        ) : (
          app && (
            <>
              <div className="ctms-tp-heading">
                <div>
                  <button
                    type="button"
                    className="ctms-tp-back"
                    onClick={() => navigate('/admin/transport-applications')}
                  >
                    <ArrowLeft size={16} /> Back to Applications
                  </button>
                  <h1>{app.application_number}</h1>
                  <p>
                    {app.applicant_name} · {app.applicant_type} ({app.registration_or_employee_id || '—'})
                  </p>
                </div>
                <div className="ctms-tp-actions">
                  <TransportStatusBadge status={app.status} />
                  {app.status === 'SUBMITTED' && (
                    <Button size="sm" variant="outline" onClick={handleUnderReview}>
                      Mark Under Review
                    </Button>
                  )}
                  {canAct && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => setDialog('info')}>
                        <HelpCircle size={15} /> Request Info
                      </Button>
                      {app.status !== 'WAITLISTED' && (
                        <Button size="sm" variant="outline" onClick={() => setDialog('waitlist')}>
                          <Clock size={15} /> Waitlist
                        </Button>
                      )}
                      <Button size="sm" variant="danger" onClick={() => setDialog('reject')}>
                        <XCircle size={15} /> Reject
                      </Button>
                      <Button size="sm" onClick={() => setDialog('approve')}>
                        <CheckCircle2 size={15} /> Approve &amp; Issue Pass
                      </Button>
                    </>
                  )}
                </div>
              </div>

              {notice && <div className="ctms-tp-notice-ok" role="status">{notice}</div>}
              {error && <div className="ctms-tp-notice-err" role="alert">{error}</div>}
              {canAct && capacityReached && (
                <div className="ctms-tp-notice-warn" role="status">
                  <strong>Capacity Reached:</strong> Schedule {app.schedule_code} currently has{' '}
                  {cap.active_passengers}/{cap.permitted_capacity} seats occupied for this period.
                  Approval will be rejected unless capacity opens up; consider placing this application on the waitlist.
                </div>
              )}

              <div className="ctms-tp-details-grid">
                <Card>
                  <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                    Applicant Information
                  </h2>
                  <dl className="ctms-tp-dl">
                    <div><dt>Full Name</dt><dd>{app.applicant_name}</dd></div>
                    <div><dt>Category</dt><dd>{app.applicant_type}</dd></div>
                    <div><dt>{app.applicant_type === 'STUDENT' ? 'Registration #' : 'Employee ID'}</dt><dd>{app.registration_or_employee_id || '—'}</dd></div>
                    <div><dt>Department</dt><dd>{app.department || '—'}</dd></div>
                    <div><dt>{app.applicant_type === 'STUDENT' ? 'Academic Year' : 'Designation'}</dt><dd>{app.applicant_type === 'STUDENT' ? `${app.student_academic_year || '—'} (Sem ${app.student_semester || '—'})` : app.staff_designation || '—'}</dd></div>
                    <div><dt>Email</dt><dd>{app.applicant_email}</dd></div>
                    <div><dt>Phone</dt><dd>{app.applicant_phone || '—'}</dd></div>
                    <div><dt>Emergency Contact</dt><dd>{app.emergency_contact_name} ({app.emergency_contact_relationship}) · {app.emergency_contact_phone}</dd></div>
                  </dl>
                </Card>

                <Card>
                  <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                    Route, Schedule &amp; Capacity
                  </h2>
                  <dl className="ctms-tp-dl">
                    <div><dt>Application Type</dt><dd>{app.application_type}</dd></div>
                    <div><dt>Academic Period</dt><dd>{app.academic_period}</dd></div>
                    <div><dt>Route</dt><dd>{app.route_code} — {app.route_name}</dd></div>
                    <div><dt>Boarding Stop</dt><dd>{app.boarding_stop_name}</dd></div>
                    <div><dt>Drop-off Stop</dt><dd>{app.dropoff_stop_name || 'Campus Destination'}</dd></div>
                    <div><dt>Schedule &amp; Vehicle</dt><dd>{app.schedule_code} ({app.departure_time}) · {app.vehicle_registration}</dd></div>
                    <div><dt>Requested Dates</dt><dd>{app.transport_start_date} to {app.transport_end_date}</dd></div>
                    <div><dt>Seat Availability</dt><dd>{cap.available_seats} / {cap.permitted_capacity} seats available</dd></div>
                    {app.passenger_code && (
                      <div><dt>Allocated Passenger</dt><dd>{app.passenger_code} · Seat #{app.seat_number}</dd></div>
                    )}
                    {app.pass_number && (
                      <div><dt>Transport Pass</dt><dd>{app.pass_number} ({app.pass_status})</dd></div>
                    )}
                  </dl>
                </Card>
              </div>

              {(app.special_requirements || app.additional_notes || app.supporting_document_url) && (
                <Card>
                  <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.6rem' }}>
                    Additional Notes &amp; Requirements
                  </h2>
                  <dl className="ctms-tp-dl">
                    {app.special_requirements && <div><dt>Special Requirements</dt><dd>{app.special_requirements}</dd></div>}
                    {app.additional_notes && <div><dt>Notes</dt><dd>{app.additional_notes}</dd></div>}
                    {app.supporting_document_url && <div><dt>Supporting Document</dt><dd>{app.supporting_document_url}</dd></div>}
                  </dl>
                </Card>
              )}

              {app.history?.length > 0 && (
                <Card>
                  <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                    Decision &amp; Audit History
                  </h2>
                  <div className="ctms-timeline">
                    {app.history.map((h) => (
                      <div className="ctms-timeline-item" key={h.id}>
                        <strong>{h.to_status}</strong>{' '}
                        <small>
                          ({h.action}) by {h.acted_by_name} · {new Date(h.created_at).toLocaleString()}
                        </small>
                        {h.notes && <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem' }}>{h.notes}</p>}
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              <ConfirmationDialog
                open={dialog === 'approve'}
                title="Approve Application & Issue Pass"
                message={`Approve ${app.application_number} for ${app.applicant_name}? This will atomically check vehicle capacity (${cap.available_seats} seats open), allocate a seat, and issue a digital pass.`}
                confirmLabel="Approve & Issue Pass"
                isProcessing={processing}
                onCancel={() => setDialog(null)}
                onConfirm={handleConfirmDialog}
              >
                <div style={{ padding: '0.75rem 1.25rem 0' }}>
                  <textarea
                    className="ctms-tp-dialog-input"
                    rows="2"
                    value={adminNotes}
                    onChange={(e) => setAdminNotes(e.target.value)}
                    placeholder="Optional administrator notes"
                  />
                </div>
              </ConfirmationDialog>

              <ConfirmationDialog
                open={dialog === 'reject'}
                title="Reject Application"
                message={`Reject ${app.application_number}? A rejection reason is required and will be shared with the applicant.`}
                confirmLabel="Reject Application"
                confirmVariant="danger"
                isProcessing={processing}
                onCancel={() => setDialog(null)}
                onConfirm={handleConfirmDialog}
              >
                <div style={{ padding: '0.75rem 1.25rem 0', display: 'grid', gap: '0.5rem' }}>
                  <textarea
                    className="ctms-tp-dialog-input"
                    rows="3"
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="Enter rejection reason (required)"
                  />
                  <input
                    className="ctms-tp-dialog-input"
                    value={adminNotes}
                    onChange={(e) => setAdminNotes(e.target.value)}
                    placeholder="Optional internal note"
                  />
                </div>
              </ConfirmationDialog>

              <ConfirmationDialog
                open={dialog === 'waitlist'}
                title="Place Application on Waitlist"
                message={`Move ${app.application_number} to the waitlist?`}
                confirmLabel="Place on Waitlist"
                isProcessing={processing}
                onCancel={() => setDialog(null)}
                onConfirm={handleConfirmDialog}
              >
                <div style={{ padding: '0.75rem 1.25rem 0', display: 'grid', gap: '0.5rem' }}>
                  <input
                    type="number"
                    min="1"
                    className="ctms-tp-dialog-input"
                    value={waitlistPosition}
                    onChange={(e) => setWaitlistPosition(e.target.value)}
                    placeholder="Optional waitlist position (auto if blank)"
                  />
                  <textarea
                    className="ctms-tp-dialog-input"
                    rows="2"
                    value={waitlistNote}
                    onChange={(e) => setWaitlistNote(e.target.value)}
                    placeholder="Optional waitlist note for applicant"
                  />
                </div>
              </ConfirmationDialog>

              <ConfirmationDialog
                open={dialog === 'info'}
                title="Request Additional Information"
                message="Specify what additional information or clarification is needed from the applicant."
                confirmLabel="Send Request"
                isProcessing={processing}
                onCancel={() => setDialog(null)}
                onConfirm={handleConfirmDialog}
              >
                <div style={{ padding: '0.75rem 1.25rem 0' }}>
                  <textarea
                    className="ctms-tp-dialog-input"
                    rows="3"
                    value={infoNote}
                    onChange={(e) => setInfoNote(e.target.value)}
                    placeholder="Describe the missing details or documents"
                  />
                </div>
              </ConfirmationDialog>
            </>
          )
        )}
      </section>
    </DashboardLayout>
  );
}
