import { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Database,
  FileSearch,
  Settings,
  Shield,
  Users,
} from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import { getSystemHealth } from '../../../services/adminSystemService';
import '../../../components/operations/operations.css';

const SECTIONS = [
  {
    title: 'User Administration',
    desc: 'Search registered users, inspect profiles, activate/suspend accounts, and trigger secure password resets.',
    to: '/admin/system/users',
    icon: Users,
  },
  {
    title: 'Roles & Permissions',
    desc: 'Review ADMIN, STUDENT, STAFF, and DRIVER permissions and active user counts.',
    to: '/admin/system/roles',
    icon: Shield,
  },
  {
    title: 'System Settings',
    desc: 'Configure institutional details, academic year, pass validity, GPS thresholds, and maintenance mode.',
    to: '/admin/system/settings',
    icon: Settings,
  },
  {
    title: 'Notification Delivery',
    desc: 'Inspect FCM push readiness, active device tokens, outbox status, and announcements.',
    to: '/admin/system/notifications',
    icon: Bell,
  },
  {
    title: 'Audit Logs',
    desc: 'Inspect immutable security and administrative action logs with correlation IDs.',
    to: '/admin/system/audit-logs',
    icon: FileSearch,
  },
  {
    title: 'System Health & Readiness',
    desc: 'Monitor PostgreSQL connectivity, recent migrations, uptime, and integration readiness.',
    to: '/admin/system/health',
    icon: Activity,
  },
  {
    title: 'Backups & Recovery',
    desc: 'Track PostgreSQL backup verification metadata, retention policy, and restore procedures.',
    to: '/admin/system/backups',
    icon: Database,
  },
];

export default function AdminSystemOverview() {
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getSystemHealth()
      .then(setHealth)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <h1>System Control Panel</h1>
            <p>Centralized administration, security governance, configuration, and operations health.</p>
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Checking system status..." />
        ) : (
          health && (
            <div className="ctms-ops-stats">
              <Card><strong>{health.database?.total_users ?? 0}</strong><div><small>Total Users</small></div></Card>
              <Card><strong>{health.database?.total_vehicles ?? 0}</strong><div><small>Vehicles</small></div></Card>
              <Card><strong>{health.database?.total_trips ?? 0}</strong><div><small>Trips</small></div></Card>
              <Card><strong>{health.database?.total_audit_logs ?? 0}</strong><div><small>Audit Entries</small></div></Card>
              <Card><strong>{Math.floor((health.uptime_seconds || 0) / 60)}m</strong><div><small>Backend Uptime</small></div></Card>
            </div>
          )
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
          {SECTIONS.map(({ title, desc, to, icon: Icon }) => (
            <Card key={to}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.55rem' }}>
                <Icon size={20} color="#1677F2" />
                <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)' }}>{title}</h2>
              </div>
              <p style={{ color: 'var(--color-text-muted)', fontSize: '0.88rem', marginBottom: '1rem' }}>{desc}</p>
              <Button to={to} size="sm" variant="outline">Open</Button>
            </Card>
          ))}
        </div>
      </section>
    </DashboardLayout>
  );
}
