import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, MapPin, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import DataTable from '../../../components/common/DataTable';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import ConfirmationDialog from '../../../components/common/ConfirmationDialog';
import TrackingStatusBadge from '../../../components/tracking/TrackingStatusBadge';
import LiveTrackingMap from '../../../components/tracking/LiveTrackingMap';
import {
  cleanupLocationHistory,
  getAdminTrackingHistory,
  getTripLocationHistory,
} from '../../../services/trackingService';
import '../../../components/tracking/tracking.css';

export default function AdminTrackingHistoryPage() {
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ status: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [selectedHistory, setSelectedHistory] = useState(null);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getAdminTrackingHistory({ ...filters, page, limit: 15 });
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    load();
  }, [load]);

  const inspectRouteHistory = async (tripId) => {
    setError('');
    try {
      const data = await getTripLocationHistory(tripId);
      setSelectedHistory(data);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCleanup = async () => {
    setCleanupOpen(false);
    setError('');
    try {
      const res = await cleanupLocationHistory();
      setNotice(`Retention cleanup completed: removed ${res.deleted_rows} expired GPS point(s) older than ${res.retention_days} days.`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const columns = [
    { key: 'trip_date', label: 'Date' },
    { key: 'route_code', label: 'Route', render: (r) => `${r.route_code} — ${r.route_name}` },
    { key: 'registration_number', label: 'Vehicle' },
    { key: 'driver_name', label: 'Driver' },
    { key: 'total_locations', label: 'GPS Points' },
    { key: 'tracking_status', label: 'Tracking', render: (r) => <TrackingStatusBadge status={r.tracking_status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <Button size="sm" variant="outline" onClick={() => inspectRouteHistory(r.trip_id)}>
          <MapPin size={14} /> Inspect
        </Button>
      ),
    },
  ];

  return (
    <DashboardLayout>
      <section className="ctms-trk-page">
        <div className="ctms-trk-heading">
          <div>
            <button type="button" className="ctms-tp-back" onClick={() => navigate('/admin/live-tracking')}>
              <ArrowLeft size={16} /> Back to Live Map
            </button>
            <h1>Trip &amp; GPS Tracking History</h1>
            <p>Inspect recorded trip paths, interruptions, and run retention cleanup.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setCleanupOpen(true)}>
            <Trash2 size={15} /> Run Retention Cleanup
          </Button>
        </div>

        {notice && <div className="ctms-trk-notice-ok" role="status">{notice}</div>}
        {error && <ErrorState message={error} onRetry={load} />}

        <Card>
          <div className="ctms-trk-filters">
            <select
              value={filters.status}
              onChange={(e) => {
                setFilters((p) => ({ ...p, status: e.target.value }));
                setPage(1);
              }}
            >
              <option value="">All Tracking Statuses</option>
              <option value="COMPLETED">Completed</option>
              <option value="ACTIVE">Active</option>
              <option value="STALE">Stale</option>
              <option value="CONNECTION_LOST">Connection Lost</option>
              <option value="NOT_STARTED">Not Started</option>
            </select>
            <input
              type="date"
              aria-label="From date"
              value={filters.from}
              onChange={(e) => {
                setFilters((p) => ({ ...p, from: e.target.value }));
                setPage(1);
              }}
            />
            <input
              type="date"
              aria-label="To date"
              value={filters.to}
              onChange={(e) => {
                setFilters((p) => ({ ...p, to: e.target.value }));
                setPage(1);
              }}
            />
          </div>
        </Card>

        {loading ? (
          <LoadingSpinner label="Loading tracking history..." />
        ) : (
          <Card>
            <DataTable
              columns={columns}
              rows={result?.items || []}
              rowKey="trip_id"
              emptyTitle="No trip tracking history"
              emptyDescription="Recorded GPS tracking sessions will appear here."
            />
          </Card>
        )}

        {selectedHistory && (
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)' }}>
                Recorded Path: {selectedHistory.trip.route_code} ({selectedHistory.trip.trip_date}) · {selectedHistory.locations.length} points
              </h2>
              <Button size="sm" variant="outline" onClick={() => setSelectedHistory(null)}>
                Close
              </Button>
            </div>
            <LiveTrackingMap
              stops={selectedHistory.trip.stops || []}
              historyPath={selectedHistory.locations}
            />
          </Card>
        )}

        <ConfirmationDialog
          open={cleanupOpen}
          title="Run GPS Location Retention Cleanup"
          message="Delete archived GPS location points older than the configured retention period for completed and cancelled trips?"
          confirmLabel="Run Cleanup"
          confirmVariant="danger"
          onCancel={() => setCleanupOpen(false)}
          onConfirm={handleCleanup}
        />
      </section>
    </DashboardLayout>
  );
}
