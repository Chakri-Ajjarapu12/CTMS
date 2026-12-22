import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, XCircle } from 'lucide-react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import EmptyState from '../../components/common/EmptyState';
import DataTable from '../../components/common/DataTable';
import TransportStatusBadge from '../../components/transport/TransportStatusBadge';
import {
  cancelMyChangeRequest,
  createChangeRequest,
  getMyChangeRequests,
  getMyPassengers,
  getTransportOptions,
} from '../../services/transportService';
import '../../components/transport/transport.css';

export default function TransportChangeRequestPage({ role = 'STUDENT' }) {
  const basePath = role === 'STAFF' ? '/staff/transport' : '/student/transport';
  const [allocations, setAllocations] = useState([]);
  const [requests, setRequests] = useState([]);
  const [options, setOptions] = useState({ routes: [], schedules: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    passenger_allocation_id: '',
    requested_route_id: '',
    requested_boarding_stop_id: '',
    requested_dropoff_stop_id: '',
    requested_schedule_id: '',
    requested_start_date: '',
    requested_end_date: '',
    reason: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [allocList, crList, opts] = await Promise.all([
        getMyPassengers(),
        getMyChangeRequests(),
        getTransportOptions(),
      ]);
      const activeAllocs = (allocList || []).filter((a) => a.allocation_status === 'ACTIVE');
      setAllocations(activeAllocs);
      setRequests(crList || []);
      setOptions(opts || { routes: [], schedules: [] });
      if (activeAllocs.length && !form.passenger_allocation_id) {
        const first = activeAllocs[0];
        setForm((prev) => ({
          ...prev,
          passenger_allocation_id: first.id,
          requested_route_id: first.route_id,
          requested_boarding_stop_id: first.boarding_stop_id,
          requested_dropoff_stop_id: first.dropoff_stop_id || '',
          requested_schedule_id: first.schedule_id,
          requested_start_date: first.transport_start_date || '',
          requested_end_date: first.transport_end_date || '',
        }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [form.passenger_allocation_id]);

  useEffect(() => {
    load();
  }, [load]);

  const selectedRoute = useMemo(
    () => options.routes.find((r) => r.id === form.requested_route_id) || null,
    [options.routes, form.requested_route_id]
  );
  const routeStops = selectedRoute?.stops || [];
  const routeSchedules = useMemo(
    () => options.schedules.filter((s) => s.route_id === form.requested_route_id),
    [options.schedules, form.requested_route_id]
  );

  const handleField = (e) => {
    const { name, value } = e.target;
    setForm((prev) => {
      const next = { ...prev, [name]: value };
      if (name === 'requested_route_id') {
        next.requested_boarding_stop_id = '';
        next.requested_dropoff_stop_id = '';
        next.requested_schedule_id = '';
      }
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      await createChangeRequest({
        ...form,
        requested_dropoff_stop_id: form.requested_dropoff_stop_id || null,
      });
      setNotice('Transport change request submitted for administrator review.');
      setForm((prev) => ({ ...prev, reason: '' }));
      await load();
    } catch (err) {
      setError(err.errors?.length ? err.errors.map((x) => x.message).join(' ') : err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id) => {
    setError('');
    try {
      await cancelMyChangeRequest(id);
      setNotice('Change request cancelled.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <DashboardLayout>
      <section className="ctms-tp-page">
        <div className="ctms-tp-heading">
          <div>
            <Link to={basePath} className="ctms-tp-back" style={{ textDecoration: 'none' }}>
              <ArrowLeft size={16} /> Back to Transport Portal
            </Link>
            <h1>Route, Stop &amp; Schedule Change Request</h1>
            <p>Request an adjustment to your active transport route, stops, or schedule.</p>
          </div>
        </div>

        {notice && <div className="ctms-tp-notice-ok" role="status">{notice}</div>}
        {error && <div className="ctms-tp-notice-err" role="alert">{error}</div>}

        {loading ? (
          <LoadingSpinner label="Loading active allocation..." />
        ) : !allocations.length ? (
          <Card>
            <EmptyState
              title="No active transport allocation"
              description="You need an approved, active passenger allocation before requesting route or stop changes."
              action={<Button to={`${basePath}/apply`}>Apply for Transport</Button>}
            />
          </Card>
        ) : (
          <>
            <Card>
              <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.85rem' }}>
                Submit Change Request
              </h2>
              <form className="ctms-tp-form" onSubmit={handleSubmit}>
                <div className="ctms-tp-grid">
                  <label>
                    Active Allocation *
                    <select
                      name="passenger_allocation_id"
                      value={form.passenger_allocation_id}
                      onChange={handleField}
                    >
                      {allocations.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.passenger_code} — {a.route_code} ({a.boarding_stop_name})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Requested Route *
                    <select
                      name="requested_route_id"
                      value={form.requested_route_id}
                      onChange={handleField}
                    >
                      <option value="">Select route</option>
                      {options.routes.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.route_code} — {r.route_name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label>
                    Requested Boarding Stop *
                    <select
                      name="requested_boarding_stop_id"
                      value={form.requested_boarding_stop_id}
                      onChange={handleField}
                    >
                      <option value="">Select boarding stop</option>
                      {routeStops
                        .filter((s) => s.pickup_enabled !== false)
                        .map((s) => (
                          <option key={s.stop_id} value={s.stop_id}>
                            #{s.stop_sequence} {s.stop_name}
                          </option>
                        ))}
                    </select>
                  </label>

                  <label>
                    Requested Drop-off Stop
                    <select
                      name="requested_dropoff_stop_id"
                      value={form.requested_dropoff_stop_id}
                      onChange={handleField}
                    >
                      <option value="">Default Campus / Route Destination</option>
                      {routeStops
                        .filter((s) => s.dropoff_enabled !== false && s.stop_id !== form.requested_boarding_stop_id)
                        .map((s) => (
                          <option key={s.stop_id} value={s.stop_id}>
                            #{s.stop_sequence} {s.stop_name}
                          </option>
                        ))}
                    </select>
                  </label>

                  <label>
                    Requested Schedule *
                    <select
                      name="requested_schedule_id"
                      value={form.requested_schedule_id}
                      onChange={handleField}
                    >
                      <option value="">Select schedule</option>
                      {routeSchedules.map((sch) => (
                        <option key={sch.id} value={sch.id}>
                          {sch.schedule_code} — {sch.departure_time} ({sch.available_seats}/{sch.permitted_capacity} seats left)
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="ctms-tp-grid">
                    <label>
                      Requested Start Date
                      <input
                        type="date"
                        name="requested_start_date"
                        value={form.requested_start_date}
                        onChange={handleField}
                      />
                    </label>
                    <label>
                      Requested End Date
                      <input
                        type="date"
                        name="requested_end_date"
                        value={form.requested_end_date}
                        onChange={handleField}
                      />
                    </label>
                  </div>
                </div>

                <label className="ctms-tp-field">
                  <span>Reason for Change *</span>
                  <textarea
                    name="reason"
                    rows="3"
                    value={form.reason}
                    onChange={handleField}
                    placeholder="Explain why you need to change your route, boarding stop, or schedule"
                    required
                  />
                </label>

                <div className="ctms-tp-actions" style={{ justifyContent: 'flex-end' }}>
                  <Button type="submit" disabled={submitting}>
                    {submitting ? 'Submitting...' : 'Submit Change Request'}
                  </Button>
                </div>
              </form>
            </Card>

            <Card>
              <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                My Change Requests
              </h2>
              <DataTable
                columns={[
                  { key: 'passenger_code', label: 'Passenger ID' },
                  {
                    key: 'current',
                    label: 'Current',
                    render: (r) => `${r.current_route_code} · ${r.current_boarding_stop_name}`,
                  },
                  {
                    key: 'requested',
                    label: 'Requested',
                    render: (r) => `${r.requested_route_code} · ${r.requested_boarding_stop_name}`,
                  },
                  { key: 'reason', label: 'Reason' },
                  { key: 'status', label: 'Status', render: (r) => <TransportStatusBadge status={r.status} /> },
                  { key: 'admin_notes', label: 'Admin Notes', render: (r) => r.admin_notes || '—' },
                  {
                    key: 'actions',
                    label: 'Actions',
                    render: (r) =>
                      r.status === 'PENDING' ? (
                        <div className="ctms-tp-table-actions">
                          <button type="button" onClick={() => handleCancel(r.id)} title="Cancel Request">
                            <XCircle size={15} />
                          </button>
                        </div>
                      ) : (
                        '—'
                      ),
                  },
                ]}
                rows={requests}
                emptyTitle="No change requests submitted"
                emptyDescription="Submitted requests will appear here with review updates."
              />
            </Card>
          </>
        )}
      </section>
    </DashboardLayout>
  );
}
