import { useEffect, useState } from 'react';
import { Clock, MapPin, Route } from 'lucide-react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import EmptyState from '../../components/common/EmptyState';
import { getTransportOptions } from '../../services/transportService';
import '../../components/operations/operations.css';

export default function ActiveRoutesPage({ role = 'STUDENT' }) {
  const [routes, setRoutes] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    getTransportOptions()
      .then((data) => {
        setRoutes(data?.routes || []);
        setSchedules(data?.schedules || []);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const filtered = routes.filter((r) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      r.route_name?.toLowerCase().includes(q) ||
      r.route_code?.toLowerCase().includes(q) ||
      r.starting_point?.toLowerCase().includes(q) ||
      r.destination?.toLowerCase().includes(q) ||
      r.stops?.some((s) => s.stop_name?.toLowerCase().includes(q))
    );
  });

  const applyPath = role === 'STAFF' ? '/staff/transport/apply' : '/student/transport/apply';

  return (
    <DashboardLayout>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <h1>Active Bus Routes &amp; Stops</h1>
            <p>Browse active campus bus routes, ordered boarding stops, and available schedules.</p>
          </div>
          <Button to={applyPath} size="sm">Apply for Transport</Button>
        </div>

        <Card>
          <input
            type="search"
            placeholder="Search by route code, route name, origin, destination, or stop..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: '100%', padding: '0.6rem 0.8rem', borderRadius: '8px', border: '1px solid var(--color-border)' }}
          />
        </Card>

        {loading ? (
          <LoadingSpinner label="Loading active bus routes..." />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : !filtered.length ? (
          <Card>
            <EmptyState
              title="No matching active routes"
              description="Try another stop or route keyword, or contact the transport office."
            />
          </Card>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem' }}>
            {filtered.map((route) => {
              const routeSchedules = schedules.filter((s) => s.route_id === route.id);
              return (
                <Card key={route.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem', marginBottom: '0.6rem' }}>
                    <div>
                      <strong style={{ color: 'var(--color-navy)', fontSize: '1.02rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Route size={16} /> {route.route_code} &mdash; {route.route_name}
                      </strong>
                      <small style={{ color: 'var(--color-text-muted)' }}>
                        {route.starting_point} &rarr; {route.destination}
                        {route.distance_km ? ` · ${route.distance_km} km` : ''}
                      </small>
                    </div>
                  </div>

                  {route.stops?.length > 0 && (
                    <div style={{ marginTop: '0.65rem' }}>
                      <strong style={{ fontSize: '0.8rem', color: 'var(--color-navy)', display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.35rem' }}>
                        <MapPin size={14} /> Stop Sequence ({route.stops.length})
                      </strong>
                      <ol style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.82rem', color: 'var(--color-text-muted)', display: 'grid', gap: '0.2rem' }}>
                        {route.stops.map((st) => (
                          <li key={st.stop_id}>
                            <strong style={{ color: 'var(--color-text)' }}>{st.stop_name}</strong>
                            {st.estimated_arrival_offset_minutes ? ` (+${st.estimated_arrival_offset_minutes} min)` : ''}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {routeSchedules.length > 0 && (
                    <div style={{ marginTop: '0.75rem', paddingTop: '0.65rem', borderTop: '1px solid var(--color-border-subtle)', fontSize: '0.82rem' }}>
                      <strong style={{ color: 'var(--color-navy)', display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.3rem' }}>
                        <Clock size={14} /> Published Schedules
                      </strong>
                      {routeSchedules.map((sch) => (
                        <div key={sch.id} style={{ color: 'var(--color-text-muted)' }}>
                          <strong>{sch.schedule_code}</strong>: {sch.departure_time} &mdash; {sch.estimated_arrival_time} ({sch.available_seats} seats open)
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </DashboardLayout>
  );
}
