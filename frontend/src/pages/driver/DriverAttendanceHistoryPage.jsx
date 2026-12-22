import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import DataTable from '../../components/common/DataTable';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import StatusBadge from '../../components/dashboard/StatusBadge';
import { getDriverAttendanceHistory } from '../../services/operationsService';
import '../../components/operations/operations.css';

export default function DriverAttendanceHistoryPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getDriverAttendanceHistory()
      .then((list) => setItems(list || []))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <button type="button" className="ctms-tp-back" onClick={() => navigate('/driver/attendance')}>
              <ArrowLeft size={16} /> Back to Trip Operations
            </button>
            <h1>Driver Attendance History</h1>
            <p>Summary of passenger boarding, drop-offs, and missed pickups on your trips.</p>
          </div>
        </div>

        {error && <ErrorState message={error} />}
        {loading ? (
          <LoadingSpinner label="Loading attendance history..." />
        ) : (
          <Card>
            <DataTable
              columns={[
                { key: 'trip_date', label: 'Date' },
                { key: 'route_code', label: 'Route', render: (r) => `${r.route_code} — ${r.route_name}` },
                { key: 'registration_number', label: 'Vehicle' },
                { key: 'boarded_count', label: 'Boarded' },
                { key: 'dropped_off_count', label: 'Dropped Off' },
                { key: 'missed_count', label: 'Absent / Missed' },
                { key: 'trip_status', label: 'Trip Status', render: (r) => <StatusBadge status={r.trip_status} /> },
                {
                  key: 'actions',
                  label: 'Roster',
                  render: (r) => (
                    <Button to={`/driver/attendance/${r.trip_id}`} size="sm" variant="outline">
                      Open
                    </Button>
                  ),
                },
              ]}
              rows={items}
              rowKey="trip_id"
              emptyTitle="No trip attendance history"
              emptyDescription="Completed and active trip attendance counts will appear here."
            />
          </Card>
        )}
      </section>
    </DashboardLayout>
  );
}
