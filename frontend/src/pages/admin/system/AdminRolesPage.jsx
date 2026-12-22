import { useEffect, useState } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import { getSystemRoles } from '../../../services/adminSystemService';
import '../../../components/operations/operations.css';

export default function AdminRolesPage() {
  const navigate = useNavigate();
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getSystemRoles()
      .then(setRoles)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <button type="button" className="ctms-tp-back" onClick={() => navigate('/admin/system')}>
              <ArrowLeft size={16} /> Back to System Control Panel
            </button>
            <h1>Role &amp; Permission Matrix</h1>
            <p>Backend-enforced RBAC roles and authorized operational capabilities.</p>
          </div>
        </div>

        {error && <ErrorState message={error} />}
        {loading ? (
          <LoadingSpinner label="Loading role matrix..." />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
            {roles.map((role) => (
              <Card key={role.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <h2 style={{ fontSize: '1.1rem', color: 'var(--color-navy)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <ShieldCheck size={18} color="#1677F2" /> {role.role_name}
                  </h2>
                  <small style={{ color: 'var(--color-text-muted)', fontWeight: 700 }}>
                    {role.active_users}/{role.total_users} active
                  </small>
                </div>
                <p style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem', marginBottom: '0.75rem' }}>
                  {role.description}
                </p>
                <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.84rem', display: 'grid', gap: '0.35rem' }}>
                  {role.permissions?.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        )}
      </section>
    </DashboardLayout>
  );
}
