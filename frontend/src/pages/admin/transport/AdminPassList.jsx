import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, QrCode } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Button from '../../../components/ui/Button';
import DataTable from '../../../components/common/DataTable';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import TransportStatusBadge from '../../../components/transport/TransportStatusBadge';
import { getAdminPasses, getTransportOptions } from '../../../services/transportService';
import '../../../components/transport/transport.css';

export default function AdminPassList() {
  const [filters, setFilters] = useState({ search: '', status: '', applicant_type: '', route_id: '' });
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [routes, setRoutes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getTransportOptions()
      .then((d) => setRoutes(d?.routes || []))
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getAdminPasses({ ...filters, page, limit: 15 });
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    const timer = window.setTimeout(load, 250);
    return () => window.clearTimeout(timer);
  }, [load]);

  const columns = [
    { key: 'pass_number', label: 'Pass Number', render: (r) => <strong>{r.pass_number}</strong> },
    {
      key: 'holder_name',
      label: 'Pass Holder',
      render: (r) => (
        <div>
          <strong>{r.holder_name}</strong>
          <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
            {r.applicant_type} · {r.registration_or_employee_id || '—'}
          </div>
        </div>
      ),
    },
    { key: 'route_name', label: 'Route', render: (r) => `${r.route_code} — ${r.route_name}` },
    { key: 'boarding_stop_name', label: 'Boarding Stop' },
    { key: 'validity', label: 'Validity', render: (r) => `${r.valid_from} → ${r.valid_until}` },
    { key: 'status', label: 'Status', render: (r) => <TransportStatusBadge status={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="ctms-tp-table-actions">
          <Link to={`/admin/transport-passes/${r.id}`} title="View Pass Details">
            <Eye size={15} />
          </Link>
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout>
      <section className="ctms-tp-page">
        <div className="ctms-tp-heading">
          <div>
            <h1>Digital Transport Passes</h1>
            <p>Manage issued student and staff digital transport passes.</p>
          </div>
          <div className="ctms-tp-actions">
            <Button to="/admin/transport-passes/verify">
              <QrCode size={16} /> Verify Transport Pass
            </Button>
          </div>
        </div>

        {error && <ErrorState message={error} onRetry={load} />}

        <div className="ctms-tp-panel">
          <div className="ctms-tp-filters">
            <input
              placeholder="Search pass #, holder name, reg/emp ID..."
              value={filters.search}
              onChange={(e) => {
                setFilters((p) => ({ ...p, search: e.target.value }));
                setPage(1);
              }}
            />
            <select
              value={filters.status}
              onChange={(e) => {
                setFilters((p) => ({ ...p, status: e.target.value }));
                setPage(1);
              }}
            >
              <option value="">All Pass Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="EXPIRED">Expired</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="REVOKED">Revoked</option>
              <option value="PENDING">Pending</option>
            </select>
            <select
              value={filters.applicant_type}
              onChange={(e) => {
                setFilters((p) => ({ ...p, applicant_type: e.target.value }));
                setPage(1);
              }}
            >
              <option value="">All Categories</option>
              <option value="STUDENT">Student</option>
              <option value="STAFF">Staff</option>
            </select>
            <select
              value={filters.route_id}
              onChange={(e) => {
                setFilters((p) => ({ ...p, route_id: e.target.value }));
                setPage(1);
              }}
            >
              <option value="">All Routes</option>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.route_code} — {r.route_name}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <LoadingSpinner label="Loading transport passes..." />
          ) : (
            <>
              <DataTable
                columns={columns}
                rows={result?.items || []}
                emptyTitle="No transport passes issued"
                emptyDescription="Passes are generated automatically upon application approval."
              />
              {result?.pagination?.total_pages > 1 && (
                <div className="ctms-tp-pagination">
                  <Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                    Previous
                  </Button>
                  <span>Page {page} of {result.pagination.total_pages}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page >= result.pagination.total_pages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </DashboardLayout>
  );
}
