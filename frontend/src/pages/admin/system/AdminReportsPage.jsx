import { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import DataTable from '../../../components/common/DataTable';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import {
  downloadCentralReport,
  getCentralReport,
} from '../../../services/adminSystemService';
import { getTransportOptions } from '../../../services/transportService';
import '../../../components/operations/operations.css';

const REPORT_CATEGORIES = [
  ['passengers', '1. Passenger Reports'],
  ['applications', '2. Transport Application Reports'],
  ['passes', '3. Transport Pass Reports'],
  ['routes', '4. Route-wise Reports'],
  ['schedules', '5. Schedule Reports'],
  ['vehicles', '6. Vehicle Reports'],
  ['drivers', '7. Driver Reports'],
  ['trips', '8. Trip Reports'],
  ['attendance', '9. Attendance Reports'],
  ['missed_pickups', '10. Missed Pickup Reports'],
  ['incidents', '11. Operational Incident Reports'],
  ['notification_delivery', '12. Notification Delivery Reports'],
];

export default function AdminReportsPage() {
  const [filters, setFilters] = useState({
    report_type: 'attendance',
    from: new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10),
    to: new Date().toISOString().slice(0, 10),
    route_id: '',
    applicant_type: '',
    status: '',
  });
  const [routes, setRoutes] = useState([]);
  const [report, setReport] = useState(null);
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
      const data = await getCentralReport(filters);
      setReport(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  const handleExport = async (format) => {
    setError('');
    try {
      const blob = await downloadCentralReport({ ...filters, format });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ctms-${filters.report_type}-report.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  };

  const rows = report?.rows || [];
  const columns = rows.length
    ? Object.keys(rows[0]).map((key) => ({
        key,
        label: key.replace(/_/g, ' ').toUpperCase(),
        render: (r) => (r[key] === null || r[key] === undefined || r[key] === '' ? '—' : String(r[key])),
      }))
    : [];

  return (
    <DashboardLayout>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <h1>Centralized Reports &amp; Exports</h1>
            <p>Generate filtered operational reports and export safely to CSV, Excel (.xlsx), or PDF.</p>
          </div>
          <div className="ctms-ops-actions">
            <Button variant="outline" size="sm" onClick={() => handleExport('csv')}>
              <Download size={15} /> CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => handleExport('xlsx')}>
              <FileSpreadsheet size={15} /> Excel (.xlsx)
            </Button>
            <Button size="sm" onClick={() => handleExport('pdf')}>
              <FileText size={15} /> PDF
            </Button>
          </div>
        </div>

        <Card>
          <div className="ctms-tp-filters">
            <select
              value={filters.report_type}
              onChange={(e) => setFilters((p) => ({ ...p, report_type: e.target.value, status: '' }))}
            >
              {REPORT_CATEGORIES.map(([val, label]) => (
                <option key={val} value={val}>{label}</option>
              ))}
            </select>
            <input
              type="date"
              aria-label="Start date"
              value={filters.from}
              onChange={(e) => setFilters((p) => ({ ...p, from: e.target.value }))}
            />
            <input
              type="date"
              aria-label="End date"
              value={filters.to}
              onChange={(e) => setFilters((p) => ({ ...p, to: e.target.value }))}
            />
            <select
              value={filters.route_id}
              onChange={(e) => setFilters((p) => ({ ...p, route_id: e.target.value }))}
            >
              <option value="">All Routes</option>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>{r.route_code} — {r.route_name}</option>
              ))}
            </select>
            <select
              value={filters.applicant_type}
              onChange={(e) => setFilters((p) => ({ ...p, applicant_type: e.target.value }))}
            >
              <option value="">All Categories</option>
              <option value="STUDENT">Student</option>
              <option value="STAFF">Staff</option>
            </select>
            <input
              placeholder="Status filter (optional)"
              value={filters.status}
              onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value }))}
            />
          </div>
        </Card>

        {error && <ErrorState message={error} onRetry={load} />}
        {loading ? (
          <LoadingSpinner label="Generating report..." />
        ) : (
          <Card>
            <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
              {report?.title || 'Report'} ({rows.length} rows)
            </h2>
            <DataTable
              columns={columns}
              rows={rows}
              rowKey={(r, idx) => r.application_number || r.pass_number || r.passenger_code || r.trip_id || idx}
              emptyTitle="No records match the selected filters"
              emptyDescription="Try widening the date range or clearing optional filters."
            />
          </Card>
        )}
      </section>
    </DashboardLayout>
  );
}
