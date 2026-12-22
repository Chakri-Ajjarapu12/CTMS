import { useCallback, useEffect, useState } from 'react';
import { Eye, PauseCircle, PlayCircle, XCircle } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import DataTable from '../../../components/common/DataTable';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import ConfirmationDialog from '../../../components/common/ConfirmationDialog';
import TransportStatusBadge from '../../../components/transport/TransportStatusBadge';
import {
  getAdminPassenger,
  getAdminPassengers,
  getTransportOptions,
  updateAdminPassengerStatus,
} from '../../../services/transportService';
import '../../../components/transport/transport.css';

export default function AdminPassengerList() {
  const [filters, setFilters] = useState({
    search: '',
    applicant_type: '',
    status: '',
    route_id: '',
    academic_period: '',
  });
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [routes, setRoutes] = useState([]);
  const [selected, setSelected] = useState(null);
  const [statusDialog, setStatusDialog] = useState(null); // { row, nextStatus }
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    getTransportOptions()
      .then((d) => setRoutes(d?.routes || []))
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getAdminPassengers({ ...filters, page, limit: 15 });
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

  const inspectPassenger = async (id) => {
    setError('');
    try {
      const detail = await getAdminPassenger(id);
      setSelected(detail);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleStatusConfirm = async () => {
    if (!statusDialog) return;
    setError('');
    setNotice('');
    try {
      const updated = await updateAdminPassengerStatus(statusDialog.row.id, {
        status: statusDialog.nextStatus,
        reason,
      });
      setStatusDialog(null);
      setReason('');
      setNotice(`Passenger ${updated.passenger_code} updated to ${updated.allocation_status}.`);
      if (selected?.id === updated.id) setSelected(updated);
      await load();
    } catch (err) {
      setError(err.message);
      setStatusDialog(null);
    }
  };

  const columns = [
    { key: 'passenger_code', label: 'Passenger ID', render: (r) => <strong>{r.passenger_code}</strong> },
    {
      key: 'passenger_name',
      label: 'Passenger',
      render: (r) => (
        <div>
          <strong>{r.passenger_name}</strong>
          <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
            {r.applicant_type} · {r.registration_or_employee_id || '—'}
          </div>
        </div>
      ),
    },
    { key: 'route_name', label: 'Route', render: (r) => `${r.route_code} — ${r.route_name}` },
    { key: 'boarding_stop_name', label: 'Boarding Stop' },
    { key: 'schedule_code', label: 'Schedule & Seat', render: (r) => `${r.schedule_code} · Seat #${r.seat_number || '—'}` },
    { key: 'academic_period', label: 'Period', render: (r) => `${r.academic_period} (${r.transport_start_date} → ${r.transport_end_date})` },
    { key: 'allocation_status', label: 'Allocation', render: (r) => <TransportStatusBadge status={r.allocation_status} /> },
    { key: 'pass_status', label: 'Pass', render: (r) => (r.pass_status ? <TransportStatusBadge status={r.pass_status} /> : '—') },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="ctms-tp-table-actions">
          <button type="button" title="View Details" onClick={() => inspectPassenger(r.id)}>
            <Eye size={15} />
          </button>
          {r.allocation_status === 'ACTIVE' && (
            <button
              type="button"
              title="Suspend Allocation"
              onClick={() => setStatusDialog({ row: r, nextStatus: 'SUSPENDED' })}
            >
              <PauseCircle size={15} />
            </button>
          )}
          {r.allocation_status === 'SUSPENDED' && (
            <button
              type="button"
              title="Reactivate Allocation"
              onClick={() => setStatusDialog({ row: r, nextStatus: 'ACTIVE' })}
            >
              <PlayCircle size={15} />
            </button>
          )}
          {['ACTIVE', 'SUSPENDED'].includes(r.allocation_status) && (
            <button
              type="button"
              title="Cancel Allocation"
              onClick={() => setStatusDialog({ row: r, nextStatus: 'CANCELLED' })}
            >
              <XCircle size={15} />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout>
      <section className="ctms-tp-page">
        <div className="ctms-tp-heading">
          <div>
            <h1>Passenger Management</h1>
            <p>View allocated student and staff passengers, seats, passes, and allocation history.</p>
          </div>
          <div className="ctms-tp-actions">
            <Button to="/admin/transport/change-requests" variant="outline">
              Change Requests
            </Button>
            <Button to="/admin/transport-passes" variant="outline">
              Transport Passes
            </Button>
          </div>
        </div>

        {notice && <div className="ctms-tp-notice-ok" role="status">{notice}</div>}
        {error && <div className="ctms-tp-notice-err" role="alert">{error}</div>}

        <div className="ctms-tp-panel">
          <div className="ctms-tp-filters">
            <input
              placeholder="Search passenger ID, name, reg/emp ID, pass #..."
              value={filters.search}
              onChange={(e) => {
                setFilters((p) => ({ ...p, search: e.target.value }));
                setPage(1);
              }}
            />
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
              value={filters.status}
              onChange={(e) => {
                setFilters((p) => ({ ...p, status: e.target.value }));
                setPage(1);
              }}
            >
              <option value="">All Allocation Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="EXPIRED">Expired</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="REPLACED">Replaced</option>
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
            <LoadingSpinner label="Loading passenger allocations..." />
          ) : (
            <>
              <DataTable
                columns={columns}
                rows={result?.items || []}
                emptyTitle="No passengers allocated yet"
                emptyDescription="Approved transport applications appear here."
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

        {selected && (
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--color-navy)' }}>
                Passenger Detail: {selected.passenger_name} ({selected.passenger_code})
              </h2>
              <Button size="sm" variant="outline" onClick={() => setSelected(null)}>
                Close
              </Button>
            </div>
            <div className="ctms-tp-details-grid">
              <dl className="ctms-tp-dl">
                <div><dt>Category / ID</dt><dd>{selected.applicant_type} · {selected.registration_or_employee_id || '—'}</dd></div>
                <div><dt>Department</dt><dd>{selected.department || '—'}</dd></div>
                <div><dt>Route &amp; Stops</dt><dd>{selected.route_code} ({selected.boarding_stop_name} → {selected.dropoff_stop_name || 'Campus'})</dd></div>
                <div><dt>Schedule &amp; Vehicle</dt><dd>{selected.schedule_code} · {selected.vehicle_registration}</dd></div>
                <div><dt>Pass Number</dt><dd>{selected.pass_number || '—'} ({selected.pass_status || '—'})</dd></div>
              </dl>
              <div>
                <strong style={{ fontSize: '0.9rem', color: 'var(--color-navy)' }}>
                  Allocation History ({selected.allocation_history?.length || 0})
                </strong>
                <div className="ctms-timeline" style={{ marginTop: '0.5rem' }}>
                  {selected.allocation_history?.map((h) => (
                    <div className="ctms-timeline-item" key={h.id}>
                      <strong>{h.passenger_code}</strong> · <TransportStatusBadge status={h.allocation_status} />
                      <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                        {h.route_code} ({h.boarding_stop_name}) · Seat #{h.seat_number || '—'} · {h.transport_start_date} → {h.transport_end_date}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        )}

        <ConfirmationDialog
          open={Boolean(statusDialog)}
          title={`Update Passenger Status to ${statusDialog?.nextStatus}`}
          message={`Change ${statusDialog?.row?.passenger_code} (${statusDialog?.row?.passenger_name}) status to ${statusDialog?.nextStatus}?`}
          confirmLabel="Confirm Update"
          confirmVariant={statusDialog?.nextStatus === 'CANCELLED' ? 'danger' : 'primary'}
          onCancel={() => setStatusDialog(null)}
          onConfirm={handleStatusConfirm}
        >
          <div style={{ padding: '0.75rem 1.25rem 0' }}>
            <input
              className="ctms-tp-dialog-input"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason or note (optional)"
            />
          </div>
        </ConfirmationDialog>
      </section>
    </DashboardLayout>
  );
}
