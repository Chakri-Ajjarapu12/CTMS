import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  History,
  LogOut as DropIcon,
  Navigation,
  QrCode,
  UserCheck,
  XCircle,
} from 'lucide-react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import EmptyState from '../../components/common/EmptyState';
import ConfirmationDialog from '../../components/common/ConfirmationDialog';
import StatusBadge from '../../components/dashboard/StatusBadge';
import { getDriverTrackingTrips, startTripTracking, stopTripTracking } from '../../services/trackingService';
import {
  correctDriverAttendance,
  getDriverTripAttendance,
  getDriverTripIssues,
  recordDriverAttendance,
  reportDriverTripIssue,
  scanDriverQrPass,
} from '../../services/operationsService';
import '../../components/operations/operations.css';

export default function DriverAttendancePage() {
  const { tripId: paramTripId } = useParams();
  const navigate = useNavigate();

  const [trips, setTrips] = useState([]);
  const [selectedTripId, setSelectedTripId] = useState(paramTripId || '');
  const [roster, setRoster] = useState(null);
  const [issues, setIssues] = useState([]);
  const [stopFilter, setStopFilter] = useState('');
  const [qrToken, setQrToken] = useState('');
  const [scanResult, setScanResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [correctTarget, setCorrectTarget] = useState(null);
  const [correctStatus, setCorrectStatus] = useState('BOARDED');
  const [correctReason, setCorrectReason] = useState('');

  const [issueForm, setIssueForm] = useState({
    issue_type: 'TRAFFIC_DELAY',
    severity: 'MEDIUM',
    delay_minutes: '',
    description: '',
  });
  const [reportingIssue, setReportingIssue] = useState(false);

  const loadTrips = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await getDriverTrackingTrips();
      setTrips(list || []);
      const target =
        paramTripId ||
        list?.find((t) => t.trip_status === 'IN_PROGRESS')?.id ||
        list?.[0]?.id ||
        '';
      setSelectedTripId(target);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [paramTripId]);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  const loadRoster = useCallback(async () => {
    if (!selectedTripId) {
      setRoster(null);
      return;
    }
    try {
      const [attData, issueList] = await Promise.all([
        getDriverTripAttendance(selectedTripId, { stop_id: stopFilter || undefined }),
        getDriverTripIssues(selectedTripId).catch(() => []),
      ]);
      setRoster(attData);
      setIssues(issueList || []);
    } catch (err) {
      setError(err.message);
    }
  }, [selectedTripId, stopFilter]);

  useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  const handleMark = async (pax, status) => {
    setError('');
    setNotice('');
    try {
      await recordDriverAttendance(selectedTripId, {
        passenger_allocation_id: pax.passenger_allocation_id,
        boarding_stop_id: pax.allocated_boarding_stop_id,
        dropoff_stop_id: pax.allocated_dropoff_stop_id,
        attendance_status: status,
      });
      setNotice(`${pax.passenger_name} marked ${status}.`);
      await loadRoster();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleQrScan = async (e) => {
    e.preventDefault();
    if (!qrToken.trim() || !selectedTripId) return;
    setError('');
    setScanResult(null);
    try {
      const res = await scanDriverQrPass(selectedTripId, {
        token: qrToken.trim(),
        boarding_stop_id: stopFilter || undefined,
      });
      setScanResult(res);
      setQrToken('');
      await loadRoster();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCorrectSubmit = async () => {
    if (!correctTarget) return;
    setError('');
    try {
      await correctDriverAttendance(selectedTripId, correctTarget.attendance_id, {
        attendance_status: correctStatus,
        reason: correctReason,
      });
      setCorrectTarget(null);
      setCorrectReason('');
      setNotice('Attendance corrected with audit log.');
      await loadRoster();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleReportIssue = async (e) => {
    e.preventDefault();
    if (!selectedTripId || reportingIssue) return;
    setReportingIssue(true);
    setError('');
    setNotice('');
    try {
      await reportDriverTripIssue(selectedTripId, {
        ...issueForm,
        delay_minutes: issueForm.delay_minutes ? Number(issueForm.delay_minutes) : null,
      });
      setIssueForm({ issue_type: 'TRAFFIC_DELAY', severity: 'MEDIUM', delay_minutes: '', description: '' });
      setNotice('Operational issue reported to administrators and affected passengers.');
      await loadRoster();
    } catch (err) {
      setError(err.message);
    } finally {
      setReportingIssue(false);
    }
  };

  const summary = roster?.summary || {};
  const trip = roster?.trip;

  return (
    <DashboardLayout>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <h1>Driver Trip Operations &amp; Attendance</h1>
            <p>Scan passenger passes, record boarding &amp; drop-offs, and report operational delays.</p>
          </div>
          <div className="ctms-ops-actions">
            <Button to="/driver/attendance/history" variant="outline" size="sm">
              <History size={15} /> Attendance History
            </Button>
            {selectedTripId && (
              <Button to={`/driver/tracking/${selectedTripId}`} variant="outline" size="sm">
                <Navigation size={15} /> Live GPS
              </Button>
            )}
          </div>
        </div>

        {notice && <div className="ctms-trk-notice-ok" role="status">{notice}</div>}
        {error && <div className="ctms-trk-notice-err" role="alert">{error}</div>}

        {loading ? (
          <LoadingSpinner label="Loading assigned trips..." />
        ) : !trips.length ? (
          <Card>
            <EmptyState
              title="No active or scheduled trips"
              description="Attendance and trip operations appear here when a trip is assigned to you."
            />
          </Card>
        ) : (
          <>
            <Card>
              <div className="ctms-ops-grid">
                <label>
                  Assigned Trip
                  <select
                    value={selectedTripId}
                    onChange={(e) => {
                      setSelectedTripId(e.target.value);
                      navigate(`/driver/attendance/${e.target.value}`);
                    }}
                  >
                    {trips.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.trip_date} · {t.route_code} — {t.route_name} ({t.trip_status})
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Filter by Route Stop
                  <select value={stopFilter} onChange={(e) => setStopFilter(e.target.value)}>
                    <option value="">All Route Stops</option>
                    {roster?.stops?.map((s) => (
                      <option key={s.stop_id} value={s.stop_id}>
                        #{s.stop_sequence} {s.stop_name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {trip && (
                <div className="ctms-ops-actions" style={{ marginTop: '0.85rem' }}>
                  {trip.trip_status !== 'IN_PROGRESS' && trip.trip_status !== 'COMPLETED' && (
                    <Button
                      size="sm"
                      onClick={async () => {
                        await startTripTracking(trip.id);
                        await loadTrips();
                        await loadRoster();
                      }}
                    >
                      Start Trip
                    </Button>
                  )}
                  {trip.trip_status === 'IN_PROGRESS' && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={async () => {
                        await stopTripTracking(trip.id, { complete_trip: true });
                        await loadTrips();
                        await loadRoster();
                      }}
                    >
                      End Trip
                    </Button>
                  )}
                </div>
              )}
            </Card>

            <div className="ctms-ops-stats">
              <Card><strong>{summary.total_expected ?? 0}</strong><div><small>Expected</small></div></Card>
              <Card><strong>{summary.boarded ?? 0}</strong><div><small>Boarded</small></div></Card>
              <Card><strong>{summary.currently_onboard ?? 0}</strong><div><small>On Board</small></div></Card>
              <Card><strong>{summary.dropped_off ?? 0}</strong><div><small>Dropped Off</small></div></Card>
              <Card><strong>{summary.expected ?? 0}</strong><div><small>Remaining</small></div></Card>
            </div>

            {/* QR Pass Scanner Input */}
            <Card>
              <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.7rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <QrCode size={18} /> Scan Transport Pass QR Code
              </h2>
              <form onSubmit={handleQrScan} style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                <input
                  value={qrToken}
                  onChange={(e) => setQrToken(e.target.value)}
                  placeholder="Scan QR or enter CTMS-... pass verification token"
                  style={{ flex: '1 1 240px', border: '1px solid var(--color-border)', borderRadius: '8px', padding: '0.65rem 0.75rem' }}
                />
                <Button type="submit" className="ctms-ops-touch-btn" disabled={!qrToken.trim()}>
                  Verify &amp; Board
                </Button>
              </form>
              {scanResult && (
                <div
                  className={scanResult.valid ? 'ctms-trk-notice-ok' : 'ctms-trk-notice-err'}
                  style={{ marginTop: '0.75rem' }}
                >
                  <strong>{scanResult.result}:</strong> {scanResult.message}
                </div>
              )}
            </Card>

            {/* Passenger Roster */}
            <Card>
              <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                Expected Passengers ({roster?.passengers?.length || 0})
              </h2>
              <div className="ctms-ops-list">
                {roster?.passengers?.length ? (
                  roster.passengers.map((pax) => (
                    <div className="ctms-ops-pax-card" key={pax.passenger_allocation_id}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <strong style={{ color: 'var(--color-navy)' }}>{pax.passenger_name}</strong>
                          <StatusBadge status={pax.attendance_status} />
                          {pax.pass_status && <StatusBadge status={pax.pass_status} />}
                        </div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                          {pax.applicant_type} · {pax.registration_or_employee_id || '—'} · Boarding: <strong>{pax.boarding_stop_name}</strong>
                          {pax.dropoff_stop_name ? ` → ${pax.dropoff_stop_name}` : ''}
                        </div>
                      </div>

                      <div className="ctms-ops-pax-btns">
                        {pax.attendance_status === 'EXPECTED' && (
                          <>
                            <Button
                              size="sm"
                              className="ctms-ops-touch-btn"
                              onClick={() => handleMark(pax, 'BOARDED')}
                            >
                              <UserCheck size={15} /> Boarded
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="ctms-ops-touch-btn"
                              onClick={() => handleMark(pax, 'ABSENT')}
                            >
                              <XCircle size={15} /> Absent
                            </Button>
                          </>
                        )}
                        {pax.attendance_status === 'BOARDED' && (
                          <Button
                            size="sm"
                            className="ctms-ops-touch-btn"
                            onClick={() => handleMark(pax, 'DROPPED_OFF')}
                          >
                            <DropIcon size={15} /> Dropped Off
                          </Button>
                        )}
                        {pax.attendance_id && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setCorrectTarget(pax);
                              setCorrectStatus(pax.attendance_status);
                            }}
                          >
                            <Edit3 size={14} /> Correct
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <p style={{ color: 'var(--color-text-muted)' }}>No passengers match the selected stop.</p>
                )}
              </div>
            </Card>

            {/* Delay & Operational Issue Reporting */}
            <Card>
              <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <AlertTriangle size={18} /> Report Delay or Operational Issue
              </h2>
              <form onSubmit={handleReportIssue} style={{ display: 'grid', gap: '0.85rem' }}>
                <div className="ctms-ops-grid">
                  <label>
                    Issue Type *
                    <select
                      value={issueForm.issue_type}
                      onChange={(e) => setIssueForm((p) => ({ ...p, issue_type: e.target.value }))}
                    >
                      <option value="TRAFFIC_DELAY">Traffic Delay</option>
                      <option value="VEHICLE_BREAKDOWN">Vehicle Breakdown</option>
                      <option value="ROUTE_OBSTRUCTION">Route Obstruction</option>
                      <option value="ACCIDENT_EMERGENCY">Accident / Emergency</option>
                      <option value="GPS_ISSUE">GPS Issue</option>
                      <option value="OTHER">Other Operational Problem</option>
                    </select>
                  </label>
                  <label>
                    Severity *
                    <select
                      value={issueForm.severity}
                      onChange={(e) => setIssueForm((p) => ({ ...p, severity: e.target.value }))}
                    >
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                      <option value="CRITICAL">Critical</option>
                    </select>
                  </label>
                  <label>
                    Estimated Delay (minutes, optional)
                    <input
                      type="number"
                      min="0"
                      max="600"
                      value={issueForm.delay_minutes}
                      onChange={(e) => setIssueForm((p) => ({ ...p, delay_minutes: e.target.value }))}
                      placeholder="e.g., 15"
                    />
                  </label>
                </div>
                <label className="ctms-ops-field">
                  <span>Description *</span>
                  <textarea
                    rows="2"
                    value={issueForm.description}
                    onChange={(e) => setIssueForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Describe the delay or issue..."
                    required
                  />
                </label>
                <div className="ctms-ops-actions" style={{ justifyContent: 'flex-end' }}>
                  <Button type="submit" variant="danger" disabled={reportingIssue}>
                    {reportingIssue ? 'Reporting...' : 'Report Issue'}
                  </Button>
                </div>
              </form>

              {issues.length > 0 && (
                <div style={{ marginTop: '1rem', display: 'grid', gap: '0.5rem' }}>
                  <strong style={{ fontSize: '0.88rem', color: 'var(--color-navy)' }}>Reported on This Trip</strong>
                  {issues.map((iss) => (
                    <div key={iss.id} className="ctms-ops-pax-card">
                      <div>
                        <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
                          <strong>{iss.issue_type}</strong>
                          <StatusBadge status={iss.severity} />
                          <StatusBadge status={iss.status} />
                        </div>
                        <small style={{ color: 'var(--color-text-muted)' }}>{iss.description}</small>
                      </div>
                      {iss.status === 'RESOLVED' && <CheckCircle2 size={18} color="#16A36A" />}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </>
        )}

        <ConfirmationDialog
          open={Boolean(correctTarget)}
          title="Correct Passenger Attendance"
          message={`Update attendance for ${correctTarget?.passenger_name}. An explanation is required for the audit trail.`}
          confirmLabel="Save Correction"
          onCancel={() => setCorrectTarget(null)}
          onConfirm={handleCorrectSubmit}
        >
          <div style={{ padding: '0.75rem 1.25rem 0', display: 'grid', gap: '0.5rem' }}>
            <select
              className="ctms-tp-dialog-input"
              value={correctStatus}
              onChange={(e) => setCorrectStatus(e.target.value)}
            >
              <option value="EXPECTED">EXPECTED</option>
              <option value="BOARDED">BOARDED</option>
              <option value="DROPPED_OFF">DROPPED_OFF</option>
              <option value="ABSENT">ABSENT</option>
              <option value="MISSED_PICKUP">MISSED_PICKUP</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
            <textarea
              className="ctms-tp-dialog-input"
              rows="2"
              value={correctReason}
              onChange={(e) => setCorrectReason(e.target.value)}
              placeholder="Reason for correction (required)"
            />
          </div>
        </ConfirmationDialog>
      </section>
    </DashboardLayout>
  );
}
