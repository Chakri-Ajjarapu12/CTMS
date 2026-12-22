import { useEffect, useState } from 'react';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import { getReadinessCheck, getSystemHealth } from '../../../services/adminSystemService';
import '../../../components/operations/operations.css';

export default function AdminSystemHealthPage() {
  const navigate = useNavigate();
  const [health, setHealth] = useState(null);
  const [ready, setReady] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    Promise.all([getSystemHealth(), getReadinessCheck().catch(() => null)])
      .then(([h, r]) => {
        setHealth(h);
        setReady(r);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  return (
    <DashboardLayout>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <button type="button" className="ctms-tp-back" onClick={() => navigate('/admin/system')}>
              <ArrowLeft size={16} /> Back to System Control Panel
            </button>
            <h1>System Health &amp; Readiness</h1>
            <p>Live PostgreSQL pool checks, schema migrations, and integration status.</p>
          </div>
          <Button variant="outline" size="sm" onClick={load}>
            <RefreshCw size={15} /> Refresh
          </Button>
        </div>

        {error && <ErrorState message={error} onRetry={load} />}
        {loading ? (
          <LoadingSpinner label="Running health checks..." />
        ) : (
          health && (
            <div className="ctms-tp-details-grid">
              <Card>
                <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                  Service &amp; Dependencies
                </h2>
                <dl className="ctms-trk-dl">
                  <div><dt>Environment</dt><dd>{health.node_env}</dd></div>
                  <div><dt>Readiness Probe</dt><dd>{ready?.ready ? 'READY' : 'NOT READY'}</dd></div>
                  <div><dt>Database</dt><dd>{health.database?.database_name}</dd></div>
                  <div><dt>Applied Migrations</dt><dd>{ready?.checks?.migrations_applied ?? '—'}</dd></div>
                  <div><dt>SMTP Email</dt><dd>{health.integrations?.smtp_configured ? 'Configured' : 'Unconfigured'}</dd></div>
                  <div><dt>Google Maps Server Key</dt><dd>{health.integrations?.google_maps_server_configured ? 'Configured' : 'Unconfigured'}</dd></div>
                  <div><dt>FCM Push Key</dt><dd>{health.integrations?.fcm_configured ? 'Configured' : 'Unconfigured'}</dd></div>
                </dl>
              </Card>

              <Card>
                <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                  Recent Migrations
                </h2>
                <dl className="ctms-trk-dl">
                  {health.recent_migrations?.map((m) => (
                    <div key={m.name}>
                      <dt>{m.name}</dt>
                      <dd>{new Date(m.run_on).toLocaleDateString()}</dd>
                    </div>
                  ))}
                </dl>
              </Card>
            </div>
          )
        )}
      </section>
    </DashboardLayout>
  );
}
