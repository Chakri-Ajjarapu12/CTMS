import { useEffect, useState } from 'react';
import { ShieldCheck, UserCircle } from 'lucide-react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import TransportStatusBadge from '../../components/transport/TransportStatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { getTransportDashboardSummary } from '../../services/transportService';
import '../../components/operations/operations.css';

export default function UserProfilePage() {
  const { user, refreshUser } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      refreshUser().catch(() => null),
      ['STUDENT', 'STAFF'].includes(user?.role)
        ? getTransportDashboardSummary().catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([, sum]) => {
        if (active) setSummary(sum);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshUser, user?.role]);

  const role = String(user?.role || '').toUpperCase();
  const profile = user?.profile || {};
  const baseTransport = role === 'STAFF' ? '/staff/transport' : '/student/transport';

  const row = (label, value) => (
    <div style={{ display: 'grid', gap: '0.2rem' }}>
      <dt style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{label}</dt>
      <dd style={{ margin: 0, fontWeight: 600, color: 'var(--color-navy)' }}>{value || '—'}</dd>
    </div>
  );

  return (
    <DashboardLayout>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <h1>My Profile</h1>
            <p>Verified institutional account details and active transportation status.</p>
          </div>
        </div>

        {error && <ErrorState message={error} />}
        {loading && !user ? (
          <LoadingSpinner label="Loading profile..." />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '1rem' }}>
            <Card>
              <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <UserCircle size={18} /> Account Information
              </h2>
              <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem' }}>
                {row('Full Name', user?.full_name)}
                {row('Email', user?.email)}
                {row('Phone', user?.phone)}
                {row('Role', role)}
                {row('Account Status', user?.account_status || (user?.is_active ? 'ACTIVE' : 'INACTIVE'))}
                {row('Email Verified', user?.is_verified ? 'Verified' : 'Pending Verification')}
              </dl>
            </Card>

            <Card>
              <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <ShieldCheck size={18} /> Institutional Details
              </h2>
              <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem' }}>
                {role === 'STUDENT' && (
                  <>
                    {row('Registration Number', profile.student_registration_number)}
                    {row('Department', profile.department)}
                    {row('Academic Year', profile.academic_year)}
                    {row('Semester / Section', profile.semester ? `Sem ${profile.semester} — ${profile.section || ''}` : null)}
                  </>
                )}
                {role === 'STAFF' && (
                  <>
                    {row('Employee ID', profile.employee_id)}
                    {row('Department', profile.department)}
                    {row('Designation', profile.designation)}
                  </>
                )}
              </dl>

              {summary && (
                <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid var(--color-border-subtle)' }}>
                  <div style={{ fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                    <strong>Transport Pass Status: </strong>
                    {summary.latest_pass ? <TransportStatusBadge status={summary.latest_pass.status} /> : 'Not Issued'}
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <Button to={baseTransport} size="sm" variant="primary">Transport Portal</Button>
                    <Button to={`${baseTransport}/pass`} size="sm" variant="outline">My Digital Pass</Button>
                  </div>
                </div>
              )}
            </Card>
          </div>
        )}
      </section>
    </DashboardLayout>
  );
}
