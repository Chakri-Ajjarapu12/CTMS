import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Eye, FileCheck2, Users } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import DataTable from '../../../components/common/DataTable';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import TransportStatusBadge from '../../../components/transport/TransportStatusBadge';
import {
  downloadAdminApplicationsCsv,
  getAdminApplications,
  getTransportOptions,
} from '../../../services/transportService';
import '../../../components/transport/transport.css';

export default function AdminApplicationList() {
  const [filters, setFilters] = useState({
    search: '',
    status: '',
    applicant_type: '',
    department: '',
    route_id: '',
    schedule_id: '',
    academic_period: '',
    date_from: '',
    date_to: '',
  });
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [options, setOptions] = useState({ routes: [], schedules: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getTransportOptions()
      .then((data) => setOptions(data || { routes: [], schedules: [] }))
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getAdminApplications({ ...filters, page, limit: 15 });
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

  const updateFilter = (e) => {
    const { name, value } = e.target;
    setFilters((prev) => ({ ...prev, [name]: value }));
    setPage(1);
  };

  const handleExport = async () => {
    try {
      const blob = await downloadAdminApplicationsCsv(filters);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'transport-applications.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  };

  const stats = result?.stats || {};
  const columns = [
    { key: 'application_number', label: 'Application #', render: (r) => <strong>{r.application_number}</strong> },
    { key: 'applicant_name', label: 'Applicant', render: (r) => (
      <div>
        <strong>{r.applicant_name}</strong>
        <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
          {r.applicant_type} · {r.registration_or_employee_id || '—'}
        </div>
      </div>
    ) },
    { key: 'department', label: 'Department', render: (r) => r.department || '—' },
    { key: 'route_name', label: 'Route', render: (r) => `${r.route_code} — ${r.route_name}` },
    { key: 'boarding_stop_name', label: 'Boarding Stop' },
    { key: 'schedule_code', label: 'Schedule', render: (r) => `${r.schedule_code} (${r.departure_time})` },
    { key: 'applied', label: 'Date', render: (r) => (r.submitted_at || r.created_at)?.slice(0, 10) },
    { key: 'status', label: 'Status', render: (r) => <TransportStatusBadge status={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="ctms-tp-table-actions">
          <Link to={`/admin/transport-applications/${r.id}`} title="Review Application">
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
            <h1>Transport Applications</h1>
            <p>Review student and staff transport registrations, capacity, and pass issuance.</p>
          </div>
          <div className="ctms-tp-actions">
            <Button to="/admin/passengers" variant="outline">
              <Users size={16} /> Passengers
            </Button>
            <Button to="/admin/transport/change-requests" variant="outline">
              <FileCheck2 size={16} /> Change Requests
            </Button>
            <Button variant="outline" onClick={handleExport}>
              <Download size={16} /> Export CSV
            </Button>
          </div>
        </div>

        <div className="ctms-tp-stats">
          {[
            ['Total', stats.total],
            ['Submitted', stats.submitted],
            ['Under Review', stats.under_review],
            ['Waitlisted', stats.waitlisted],
            ['Approved', stats.approved],
            ['Rejected', stats.rejected],
          ].map(([label, val]) => (
            <Card key={label}>
              <div className="ctms-tp-stat-card">
                <div>
                  <strong>{val ?? 0}</strong>
                  <small>{label}</small>
                </div>
              </div>
            </Card>
          ))}
        </div>

        {error && <ErrorState message={error} onRetry={load} />}

        <div className="ctms-tp-panel">
          <div className="ctms-tp-filters">
            <input
              name="search"
              placeholder="Search app #, name, reg/emp ID, route..."
              value={filters.search}
              onChange={updateFilter}
            />
            <select name="status" value={filters.status} onChange={updateFilter}>
              <option value="">All Statuses</option>
              <option value="SUBMITTED">Submitted</option>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="WAITLISTED">Waitlisted</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="DRAFT">Draft</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            <select name="applicant_type" value={filters.applicant_type} onChange={updateFilter}>
              <option value="">All Categories</option>
              <option value="STUDENT">Student</option>
              <option value="STAFF">Staff</option>
            </select>
            <input
              name="department"
              placeholder="Department..."
              value={filters.department}
              onChange={updateFilter}
            />
            <select name="route_id" value={filters.route_id} onChange={updateFilter}>
              <option value="">All Routes</option>
              {options.routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.route_code} — {r.route_name}
                </option>
              ))}
            </select>
            <select name="schedule_id" value={filters.schedule_id} onChange={updateFilter}>
              <option value="">All Schedules</option>
              {options.schedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.schedule_code} ({s.departure_time})
                </option>
              ))}
            </select>
            <input
              name="academic_period"
              placeholder="Period (e.g. 2026-27)"
              value={filters.academic_period}
              onChange={updateFilter}
            />
            <input
              type="date"
              name="date_from"
              aria-label="Application date from"
              value={filters.date_from}
              onChange={updateFilter}
            />
          </div>

          {loading ? (
            <LoadingSpinner label="Loading transport applications..." />
          ) : (
            <>
              <DataTable
                columns={columns}
                rows={result?.items || []}
                emptyTitle="No matching applications"
                emptyDescription="Adjust filters or wait for student and staff submissions."
              />
              {result?.pagination?.total_pages > 1 && (
                <div className="ctms-tp-pagination">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page === 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Previous
                  </Button>
                  <span>
                    Page {page} of {result.pagination.total_pages}
                  </span>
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
