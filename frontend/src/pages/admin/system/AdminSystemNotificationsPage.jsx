import { useEffect, useState } from 'react';
import { ArrowLeft, Bell, Megaphone } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import { getSystemNotificationsStatus } from '../../../services/adminSystemService';
import '../../../components/operations/operations.css';

export default function AdminSystemNotificationsPage() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getSystemNotificationsStatus()
      .then(setData)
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
            <h1>Notification Delivery &amp; Outbox</h1>
            <p>Monitor in-app notifications, push token inventory, and FCM configuration.</p>
          </div>
          <div className="ctms-ops-actions">
            <Button to="/admin/notifications/announcements" size="sm">
              <Megaphone size={15} /> Announcements
            </Button>
            <Button to="/admin/notifications" variant="outline" size="sm">
              <Bell size={15} /> Inbox
            </Button>
          </div>
        </div>

        {error && <ErrorState message={error} />}
        {loading ? (
          <LoadingSpinner label="Loading notification delivery metrics..." />
        ) : (
          data && (
            <>
              <div className="ctms-ops-stats">
                <Card><strong>{data.notifications?.total ?? 0}</strong><div><small>Total Notifications</small></div></Card>
                <Card><strong>{data.notifications?.sent_today ?? 0}</strong><div><small>Sent Today</small></div></Card>
                <Card><strong>{data.notifications?.unread ?? 0}</strong><div><small>Unread</small></div></Card>
                <Card><strong>{data.device_tokens?.active_tokens ?? 0}</strong><div><small>Active Push Tokens</small></div></Card>
                <Card><strong>{data.fcm_configured ? 'Configured' : 'Unconfigured'}</strong><div><small>FCM Server Key</small></div></Card>
              </div>
              <Card>
                <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
                  Outbox Delivery Breakdown
                </h2>
                <dl className="ctms-trk-dl">
                  {data.outbox_by_status?.length ? (
                    data.outbox_by_status.map((row) => (
                      <div key={row.delivery_status}>
                        <dt>{row.delivery_status}</dt>
                        <dd>{row.count}</dd>
                      </div>
                    ))
                  ) : (
                    <div><dt>Outbox</dt><dd>No push deliveries queued yet</dd></div>
                  )}
                </dl>
              </Card>
            </>
          )
        )}
      </section>
    </DashboardLayout>
  );
}
