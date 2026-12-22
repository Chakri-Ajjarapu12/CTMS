import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, BarChart3, CheckCircle2, RefreshCw, Search } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import DataTable from '../../../components/common/DataTable';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import ConfirmationDialog from '../../../components/common/ConfirmationDialog';
import StatusBadge from '../../../components/dashboard/StatusBadge';
import {
  detectMissedPickups,
  getAdminAttendanceDashboard,
  getAdminOperationalIssues,
  getAdminTripAttendance,
  updateAdminIssueStatus,
} from '../../../services/operationsService';
import '../../../components/operations/operations.css';

export default function AdminAttendanceDashboardPage() {
  const { tripId: paramTripId } = useParams();
  const navigate = useNavigate();

  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [dashboard, setDashboard] = useState(null);
  const [tripDetail, setTripDetail] = useState(null);
  const [issues, setIssues] = useState([]);
  const [resolveTarget, setResolveTarget] = useState(null);
  const [adminNotes, setAdminNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dash, iss] = await Promise.all([
        getAdminAttendanceDashboard({ date }),
        getAdminOperationalIssues({ limit: 15 }),
      ]);
      setDashboard(dash);
      setIssues(iss?.items || []);
      if (paramTripId) {
        const td = await getAdminTripAttendance(paramTripId);
        setTripDetail(td);
      } else {
        setTripDetail(null);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [date, paramTripId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleMissedScan = async () => {
    setError('');
    setNotice('');
    try {
      const alerts = await detectMissedPickups();
      setNotice(`Missed pickup check complete: ${alerts.length} new alert(s) generated.`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleResolveIssue = async () => {
    if (!resolveTarget) return;
    setError('');
    try {
      await updateAdminIssueStatus(resolveTarget.id, { status: 'RESOLVED', admin_notes: adminNotes });
      setResolveTarget(null);
      setAdminNotes('');
      setNotice('Operational issue marked as RESOLVED.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const s = dashboard?.summary || {};

  return (
    <DashboardLayout>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <h1>Attendance &amp; Transport Operations</h1>
            <p>Monitor daily trip attendance, missed pickups, and driver-reported operational issues.</p>
          </div>
          <div className="ctms-ops-actions">
            <Button to="/admin/attendance/reports" variant="outline" size="sm">
              <BarChart3 size={15} /> Reports &amp; Exports
            </Button>
            <Button variant="outline" size="sm" onClick={handleMissedScan}>
              <Search size={15} /> Check Missed Pickups
            </Button>
            <Button variant="outline" size="sm" onClick={load}>
              <RefreshCw size={15} /> Refresh
            </Button>
          </div>
        </div>

        {notice && <div className="ctms-trk-notice-ok" role="status">{notice}</div>}
        {error && <ErrorState message={error} onRetry={load} />}

        <div className="ctms-ops-stats">
          <Card><strong>{s.total_trips ?? 0}</strong><div><small>Today&apos;s Trips</small></div></Card>
          <Card><strong>{s.expected ?? 0}</strong><div><small>Expected Passengers</small></div></Card>
          <Card><strong>{s.boarded ?? 0}</strong><div><small>Boarded</small></div></Card>
          <Card><strong>{s.dropped_off ?? 0}</strong><div><small>Dropped Off</small></div></Card>
          <Card><strong>{s.absent ?? 0}</strong><div><small>Absent</small></div></Card>
          <Card><strong>{s.missed_pickup ?? 0}</strong><div><small>Missed Pickups</small></div></Card>
          <Card><strong>{s.completion_rate ?? 100}%</strong><div><small>Completion Rate</small></div></Card>
        </div>

        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', flexWrap: 'wrap', gap: '0.75rem' }}>
            <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)' }}>Scheduled Trips Attendance</h2>
            <input
              type="date"
              aria-label="Attendance date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              style={{ border: '1px solid var(--color-border)', borderRadius: '8px', padding: '0.45rem 0.7rem' }}
            />
          </div>

          {loading ? (
            <LoadingSpinner label="Loading attendance summary..." />
          ) : (
            <DataTable
              columns={[
                { key: 'route_code', label: 'Route', render: (r) => `${r.route_code} — ${r.route_name}` },
                { key: 'registration_number', label: 'Vehicle' },
                { key: 'driver_name', label: 'Driver' },
                { key: 'expected_count', label: 'Expected' },
                { key: 'boarded_count', label: 'Boarded' },
                { key: 'dropped_off_count', label: 'Dropped Off' },
                { key: 'missed_pickup_count', label: 'Missed' },
                { key: 'trip_status', label: 'Status', render: (r) => <StatusBadge status={r.trip_status} /> },
                {
                  key: 'actions',
                  label: 'Inspect',
                  render: (r) => (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => navigate(`/admin/attendance/${r.trip_id}`)}
                    >
                      Roster
                    </Button>
                  ),
                },
              ]}
              rows={dashboard?.trips || []}
              rowKey="trip_id"
              emptyTitle="No trips scheduled for this date"
              emptyDescription="Select another date to inspect attendance."
            />
          )}
        </Card>

        {tripDetail && (
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)' }}>
                Trip Roster: {tripDetail.trip.route_code} ({tripDetail.trip.trip_date})
              </h2>
              <Button size="sm" variant="outline" onClick={() => navigate('/admin/attendance')}>
                Close Roster
              </Button>
            </div>
            <DataTable
              columns={[
                { key: 'passenger_name', label: 'Passenger' },
                { key: 'applicant_type', label: 'Category' },
                { key: 'boarding_stop_name', label: 'Boarding Stop' },
                { key: 'attendance_status', label: 'Attendance', render: (r) => <StatusBadge status={r.attendance_status} /> },
                { key: 'verification_method', label: 'Method' },
                { key: 'remarks', label: 'Remarks', render: (r) => r.remarks || '—' },
              ]}
              rows={tripDetail.passengers || []}
              rowKey="passenger_allocation_id"
              emptyTitle="No expected passengers"
              emptyDescription="No active passenger allocations match this trip."
            />
          </Card>
        )}

        <Card>
          <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <AlertTriangle size={18} /> Operational Issues &amp; Delays
          </h2>
          <DataTable
            columns={[
              { key: 'issue_type', label: 'Type' },
              { key: 'route_code', label: 'Route' },
              { key: 'driver_name', label: 'Driver' },
              { key: 'severity', label: 'Severity', render: (r) => <StatusBadge status={r.severity} /> },
              { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
              { key: 'description', label: 'Description' },
              {
                key: 'actions',
                label: 'Action',
                render: (r) =>
                  r.status !== 'RESOLVED' ? (
                    <Button size="sm" onClick={() => setResolveTarget(r)}>
                      <CheckCircle2 size={14} /> Resolve
                    </Button>
                  ) : (
                    'Resolved'
                  ),
              },
            ]}
            rows={issues}
            emptyTitle="No operational issues reported"
            emptyDescription="Driver delay and incident reports appear here."
          />
        </Card>

        <ConfirmationDialog
          open={Boolean(resolveTarget)}
          title="Resolve Operational Issue"
          message={`Mark ${resolveTarget?.issue_type} on ${resolveTarget?.route_code} as RESOLVED?`}
          confirmLabel="Mark Resolved"
          onCancel={() => setResolveTarget(null)}
          onConfirm={handleResolveIssue}
        >
          <div style={{ padding: '0.75rem 1.25rem 0' }}>
            <textarea
              className="ctms-tp-dialog-input"
              rows="2"
              value={adminNotes}
              onChange={(e) => setAdminNotes(e.target.value)}
              placeholder="Resolution notes (optional)"
            />
          </div>
        </ConfirmationDialog>
      </section>
    </DashboardLayout>
  );
}
