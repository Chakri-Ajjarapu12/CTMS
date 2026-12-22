import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import DataTable from '../../../components/common/DataTable';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import { getAuditLogs } from '../../../services/adminSystemService';
import '../../../components/operations/operations.css';

export default function AdminAuditLogsPage() {
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ search: '', entity_type: '', action: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getAuditLogs({ ...filters, page, limit: 25 });
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    const t = window.setTimeout(load, 250);
    return () => window.clearTimeout(t);
  }, [load]);

  const columns = [
    { key: 'created_at', label: 'Timestamp', render: (r) => new Date(r.created_at).toLocaleString() },
    { key: 'actor_name', label: 'Actor', render: (r) => r.actor_name || r.actor_email || 'System' },
    { key: 'action', label: 'Action', render: (r) => <strong>{r.action}</strong> },
    { key: 'entity_type', label: 'Entity' },
    { key: 'entity_id', label: 'Target ID', render: (r) => r.entity_id || '—' },
    { key: 'correlation_id', label: 'Correlation ID', render: (r) => r.correlation_id || '—' },
  ];

  return (
    <DashboardLayout>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <button type="button" className="ctms-tp-back" onClick={() => navigate('/admin/system')}>
              <ArrowLeft size={16} /> Back to System Control Panel
            </button>
            <h1>Immutable Audit Logs</h1>
            <p>Review security, authentication, approval, pass, and configuration audit records.</p>
          </div>
        </div>

        {error && <ErrorState message={error} onRetry={load} />}

        <Card>
          <div className="ctms-tp-filters">
            <input
              placeholder="Search actor, action, entity ID..."
              value={filters.search}
              onChange={(e) => {
                setFilters((p) => ({ ...p, search: e.target.value }));
                setPage(1);
              }}
            />
            <input
              placeholder="Entity type (e.g. AUTH, USER, TRANSPORT_PASS)"
              value={filters.entity_type}
              onChange={(e) => {
                setFilters((p) => ({ ...p, entity_type: e.target.value }));
                setPage(1);
              }}
            />
            <input
              type="date"
              value={filters.from}
              onChange={(e) => {
                setFilters((p) => ({ ...p, from: e.target.value }));
                setPage(1);
              }}
            />
            <input
              type="date"
              value={filters.to}
              onChange={(e) => {
                setFilters((p) => ({ ...p, to: e.target.value }));
                setPage(1);
              }}
            />
          </div>

          {loading ? (
            <LoadingSpinner label="Loading audit logs..." />
          ) : (
            <>
              <DataTable columns={columns} rows={result?.items || []} emptyTitle="No matching audit logs" />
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
        </Card>
      </section>
    </DashboardLayout>
  );
}
