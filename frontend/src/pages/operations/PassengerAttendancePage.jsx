import { useEffect, useState } from 'react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import DataTable from '../../components/common/DataTable';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import StatusBadge from '../../components/dashboard/StatusBadge';
import { getStaffAttendanceMe, getStudentAttendanceMe } from '../../services/operationsService';
import '../../components/operations/operations.css';

export default function PassengerAttendancePage({ role = 'STUDENT' }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const loader = role === 'STAFF' ? getStaffAttendanceMe : getStudentAttendanceMe;
    loader()
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [role]);

  return (
    <DashboardLayout>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <h1>My Bus Attendance History</h1>
            <p>Track your recorded bus boarding, drop-offs, and attendance status.</p>
          </div>
        </div>

        {error && <ErrorState message={error} />}
        {loading ? (
          <LoadingSpinner label="Loading your attendance records..." />
        ) : (
          <Card>
            <DataTable
              columns={[
                { key: 'trip_date', label: 'Date' },
                { key: 'route_code', label: 'Route', render: (r) => `${r.route_code} — ${r.route_name}` },
                { key: 'registration_number', label: 'Vehicle' },
                { key: 'boarding_stop_name', label: 'Boarding Stop' },
                { key: 'attendance_status', label: 'Status', render: (r) => <StatusBadge status={r.attendance_status} /> },
                {
                  key: 'boarded_at',
                  label: 'Boarded At',
                  render: (r) => (r.boarded_at ? new Date(r.boarded_at).toLocaleTimeString() : '—'),
                },
                {
                  key: 'dropped_off_at',
                  label: 'Dropped Off',
                  render: (r) => (r.dropped_off_at ? new Date(r.dropped_off_at).toLocaleTimeString() : '—'),
                },
              ]}
              rows={data?.items || []}
              emptyTitle="No attendance records yet"
              emptyDescription="Your boarding and drop-off attendance records will appear here."
            />
          </Card>
        )}
      </section>
    </DashboardLayout>
  );
}
