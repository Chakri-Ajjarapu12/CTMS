import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import { getAnalyticsDashboard } from '../../../services/adminSystemService';
import { getTransportOptions } from '../../../services/transportService';
import { getOrConnectTrackingSocket } from '../../../services/socketService';
import '../../../components/operations/operations.css';

const CHART_COLORS = ['#1677F2', '#12366B', '#16A36A', '#F5A623', '#E53935'];

export default function AdminAnalyticsPage() {
  const [filters, setFilters] = useState({ preset: '30d', from: '', to: '', route_id: '' });
  const [routes, setRoutes] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getTransportOptions()
      .then((d) => setRoutes(d?.routes || []))
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await getAnalyticsDashboard(filters);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  // Live refresh via Socket.IO with periodic fallback
  useEffect(() => {
    const socket = getOrConnectTrackingSocket();
    const refresh = () => load();
    if (socket) {
      socket.on('attendance:updated', refresh);
      socket.on('trip:issue:reported', refresh);
      socket.on('trip:issue:resolved', refresh);
    }
    const timer = window.setInterval(load, 30000);
    return () => {
      window.clearInterval(timer);
      if (socket) {
        socket.off('attendance:updated', refresh);
        socket.off('trip:issue:reported', refresh);
        socket.off('trip:issue:resolved', refresh);
      }
    };
  }, [load]);

  const ov = data?.overview || {};
  const live = data?.live_operations || {};
  const fleet = data?.fleet || {};
  const drv = data?.drivers || {};

  return (
    <DashboardLayout>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <h1>CTMS Analytics Dashboard</h1>
            <p>Real-time transportation usage, capacity utilization, fleet, and driver metrics.</p>
          </div>
          <div className="ctms-ops-actions">
            <Button to="/admin/reports" variant="outline" size="sm">
              Central Reports &amp; Exports
            </Button>
            <Button variant="outline" size="sm" onClick={load}>
              <RefreshCw size={15} /> Refresh
            </Button>
          </div>
        </div>

        <Card>
          <div className="ctms-tp-filters">
            <select
              value={filters.preset}
              onChange={(e) => setFilters((p) => ({ ...p, preset: e.target.value, from: '', to: '' }))}
            >
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="month">Current Month</option>
              <option value="year">Academic Year (365d)</option>
              <option value="custom">Custom Range</option>
            </select>
            {filters.preset === 'custom' && (
              <>
                <input
                  type="date"
                  value={filters.from}
                  onChange={(e) => setFilters((p) => ({ ...p, from: e.target.value }))}
                />
                <input
                  type="date"
                  value={filters.to}
                  onChange={(e) => setFilters((p) => ({ ...p, to: e.target.value }))}
                />
              </>
            )}
            <select
              value={filters.route_id}
              onChange={(e) => setFilters((p) => ({ ...p, route_id: e.target.value }))}
            >
              <option value="">All Active Routes</option>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.route_code} — {r.route_name}
                </option>
              ))}
            </select>
          </div>
        </Card>

        {error && <ErrorState message={error} onRetry={load} />}
        {loading ? (
          <LoadingSpinner label="Computing live database analytics..." />
        ) : (
          data && (
            <>
              <div className="ctms-ops-stats">
                <Card><strong>{ov.total_students ?? 0}</strong><div><small>Active Students</small></div></Card>
                <Card><strong>{ov.total_staff ?? 0}</strong><div><small>Active Staff</small></div></Card>
                <Card><strong>{ov.active_drivers ?? 0}</strong><div><small>Active Drivers</small></div></Card>
                <Card><strong>{ov.available_vehicles ?? 0}/{ov.total_vehicles ?? 0}</strong><div><small>Vehicles Available</small></div></Card>
                <Card><strong>{ov.active_routes ?? 0}</strong><div><small>Active Routes</small></div></Card>
                <Card><strong>{ov.published_schedules ?? 0}</strong><div><small>Published Schedules</small></div></Card>
                <Card><strong>{ov.active_passes ?? 0}</strong><div><small>Active Passes</small></div></Card>
                <Card><strong>{ov.pending_applications ?? 0}</strong><div><small>Pending Applications</small></div></Card>
              </div>

              <div className="ctms-tp-details-grid">
                <Card>
                  <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                    Daily Attendance &amp; Missed Pickup Trend ({data.usage?.attendance_rate_percent ?? 0}% avg)
                  </h2>
                  <div style={{ width: '100%', height: 280 }}>
                    <ResponsiveContainer>
                      <AreaChart data={data.usage?.daily_series || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E6EEF8" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} />
                        <Tooltip />
                        <Legend />
                        <Area type="monotone" dataKey="boarded" stackId="1" stroke="#1677F2" fill="#EAF3FF" name="Boarded" />
                        <Area type="monotone" dataKey="absent" stackId="1" stroke="#F5A623" fill="#FEF5E6" name="Absent" />
                        <Area type="monotone" dataKey="missed_pickups" stackId="1" stroke="#E53935" fill="#FDECEA" name="Missed" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </Card>

                <Card>
                  <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                    Route Passenger Utilization
                  </h2>
                  <div style={{ width: '100%', height: 280 }}>
                    <ResponsiveContainer>
                      <BarChart data={data.usage?.route_utilization || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E6EEF8" />
                        <XAxis dataKey="route_code" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="active_passengers" fill="#1677F2" name="Active Passengers" />
                        <Bar dataKey="total_capacity" fill="#12366B" name="Capacity" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>

                <Card>
                  <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                    Fleet Status Distribution
                  </h2>
                  <div style={{ width: '100%', height: 260 }}>
                    <ResponsiveContainer>
                      <PieChart>
                        <Pie
                          data={fleet.status_distribution || []}
                          dataKey="count"
                          nameKey="status"
                          cx="50%"
                          cy="50%"
                          outerRadius={85}
                          label
                        >
                          {(fleet.status_distribution || []).map((entry, idx) => (
                            <Cell key={entry.status} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </Card>

                <Card>
                  <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                    Student vs Staff Usage &amp; Live Operations
                  </h2>
                  <dl className="ctms-trk-dl">
                    {data.usage?.student_vs_staff?.map((row) => (
                      <div key={row.category}>
                        <dt>Active {row.category} Passengers</dt>
                        <dd>{row.active_passengers}</dd>
                      </div>
                    ))}
                    <div><dt>Active Trips / Tracked Buses</dt><dd>{live.active_trips ?? 0} / {live.tracked_vehicles ?? 0}</dd></div>
                    <div><dt>Stale GPS / Delayed Trips</dt><dd>{live.stale_vehicles ?? 0} / {live.delayed_trips ?? 0}</dd></div>
                    <div><dt>Open Incidents / Missed Today</dt><dd>{live.open_incidents ?? 0} / {live.missed_pickups_today ?? 0}</dd></div>
                    <div><dt>Maintenance / Insurance Alerts (30d)</dt><dd>{fleet.maintenance_summary?.upcoming_maintenance_30d ?? 0} / {fleet.maintenance_summary?.insurance_alerts_30d ?? 0}</dd></div>
                    <div><dt>Driver License Alerts (30d)</dt><dd>{drv.license_expiry_alerts ?? 0} ({drv.drivers_on_trips ?? 0} on trips)</dd></div>
                  </dl>
                </Card>
              </div>
            </>
          )
        )}
      </section>
    </DashboardLayout>
  );
}
