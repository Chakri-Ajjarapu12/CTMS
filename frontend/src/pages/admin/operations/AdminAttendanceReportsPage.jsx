import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Download } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import DataTable from '../../../components/common/DataTable';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import {
  downloadAdminAttendanceReportCsv,
  getAdminAttendanceReports,
} from '../../../services/operationsService';
import '../../../components/operations/operations.css';

export default function AdminAttendanceReportsPage() {
  const navigate = useNavigate();
  const [reportType, setReportType] = useState('daily');
  const [from, setFrom] = useState(new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getAdminAttendanceReports({ report_type: reportType, from, to });
      setReport(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [reportType, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const handleExport = async () => {
    try {
      const blob = await downloadAdminAttendanceReportCsv({ report_type: reportType, from, to });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ctms-${reportType}-report.csv`;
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
      }))
    : [];

  return (
    <DashboardLayout>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <button type="button" className="ctms-tp-back" onClick={() => navigate('/admin/attendance')}>
              <ArrowLeft size={16} /> Back to Attendance Dashboard
            </button>
            <h1>Attendance &amp; Operations Reports</h1>
            <p>Generate and export daily, route, student, staff, missed pickup, and incident reports.</p>
          </div>
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download size={15} /> Export CSV
          </Button>
        </div>

        <Card>
          <div className="ctms-ops-grid">
            <label>
              Report Type
              <select value={reportType} onChange={(e) => setReportType(e.target.value)}>
                <option value="daily">Daily / Trip-wise Attendance</option>
                <option value="route">Route-wise Passenger Attendance</option>
                <option value="student">Student Attendance History</option>
                <option value="staff">Staff Attendance History</option>
                <option value="driver_operations">Driver Trip Operations</option>
                <option value="missed_pickups">Missed Pickups &amp; Absences</option>
                <option value="incidents">Operational Incidents</option>
              </select>
            </label>
            <div className="ctms-ops-grid">
              <label>
                From Date
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label>
                To Date
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </label>
            </div>
          </div>
        </Card>

        {error && <ErrorState message={error} onRetry={load} />}
        {loading ? (
          <LoadingSpinner label="Generating report..." />
        ) : (
          <Card>
            <DataTable
              columns={columns}
              rows={rows}
              rowKey={(row, idx) => row.trip_id || row.id_number || row.route_code || idx}
              emptyTitle="No records for selected range"
              emptyDescription="Adjust the report type or date range."
            />
          </Card>
        )}
      </section>
    </DashboardLayout>
  );
}
