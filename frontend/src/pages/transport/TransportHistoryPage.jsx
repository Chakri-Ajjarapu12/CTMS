import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import DataTable from '../../components/common/DataTable';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import TransportStatusBadge from '../../components/transport/TransportStatusBadge';
import {
  getMyChangeRequests,
  getMyPassengers,
  getMyTransportApplications,
} from '../../services/transportService';
import '../../components/transport/transport.css';

export default function TransportHistoryPage({ role = 'STUDENT' }) {
  const basePath = role === 'STAFF' ? '/staff/transport' : '/student/transport';
  const [applications, setApplications] = useState([]);
  const [allocations, setAllocations] = useState([]);
  const [changeRequests, setChangeRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    Promise.all([
      getMyTransportApplications({ limit: 50 }),
      getMyPassengers(),
      getMyChangeRequests(),
    ])
      .then(([appData, allocList, crList]) => {
        setApplications(appData?.items || []);
        setAllocations(allocList || []);
        setChangeRequests(crList || []);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  return (
    <DashboardLayout>
      <section className="ctms-tp-page">
        <div className="ctms-tp-heading">
          <div>
            <Link to={basePath} className="ctms-tp-back" style={{ textDecoration: 'none' }}>
              <ArrowLeft size={16} /> Back to Transport Portal
            </Link>
            <h1>Transportation History</h1>
            <p>Complete history of your applications, passenger allocations, and change requests.</p>
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading transport history..." />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : (
          <>
            <Card>
              <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                Passenger Allocations
              </h2>
              <DataTable
                columns={[
                  { key: 'passenger_code', label: 'Passenger ID' },
                  { key: 'academic_period', label: 'Period' },
                  { key: 'route_name', label: 'Route', render: (r) => `${r.route_code} — ${r.route_name}` },
                  { key: 'boarding_stop_name', label: 'Boarding Stop' },
                  { key: 'seat_number', label: 'Seat', render: (r) => (r.seat_number ? `#${r.seat_number}` : '—') },
                  { key: 'dates', label: 'Validity', render: (r) => `${r.transport_start_date} → ${r.transport_end_date}` },
                  { key: 'allocation_status', label: 'Status', render: (r) => <TransportStatusBadge status={r.allocation_status} /> },
                ]}
                rows={allocations}
                emptyTitle="No passenger allocations"
                emptyDescription="Approved applications will appear here with seat and pass details."
              />
            </Card>

            <Card>
              <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                Application History
              </h2>
              <DataTable
                columns={[
                  { key: 'application_number', label: 'Application #' },
                  { key: 'application_type', label: 'Type' },
                  { key: 'academic_period', label: 'Period' },
                  { key: 'route_name', label: 'Route', render: (r) => `${r.route_code} — ${r.route_name}` },
                  { key: 'boarding_stop_name', label: 'Stop' },
                  { key: 'status', label: 'Status', render: (r) => <TransportStatusBadge status={r.status} /> },
                ]}
                rows={applications}
                emptyTitle="No application history"
                emptyDescription="Your submitted and draft applications will be listed here."
              />
            </Card>

            <Card>
              <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                Route &amp; Stop Change Requests
              </h2>
              <DataTable
                columns={[
                  { key: 'passenger_code', label: 'Passenger ID' },
                  { key: 'requested_route_name', label: 'Requested Route', render: (r) => `${r.requested_route_code} — ${r.requested_route_name}` },
                  { key: 'requested_boarding_stop_name', label: 'Requested Stop' },
                  { key: 'reason', label: 'Reason' },
                  { key: 'status', label: 'Status', render: (r) => <TransportStatusBadge status={r.status} /> },
                ]}
                rows={changeRequests}
                emptyTitle="No change requests"
                emptyDescription="Any route, stop, or schedule change requests will appear here."
              />
            </Card>
          </>
        )}
      </section>
    </DashboardLayout>
  );
}
