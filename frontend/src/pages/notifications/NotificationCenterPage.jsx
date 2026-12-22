import { useCallback, useEffect, useState } from 'react';
import { Bell, Check, CheckCheck, Lock, Megaphone, Trash2 } from 'lucide-react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/common/Badge';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import EmptyState from '../../components/common/EmptyState';
import { useAuth } from '../../hooks/useAuth';
import {
  archiveNotification,
  getNotificationPreferences,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  updateNotificationPreferences,
} from '../../services/operationsService';
import '../../components/operations/operations.css';

export default function NotificationCenterPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('inbox'); // 'inbox' | 'preferences'
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [data, setData] = useState(null);
  const [prefs, setPrefs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadInbox = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getNotifications({
        unread: unreadOnly ? 'true' : undefined,
        category: categoryFilter || undefined,
        limit: 30,
      });
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [unreadOnly, categoryFilter]);

  const loadPrefs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await getNotificationPreferences();
      setPrefs(list || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'inbox') loadInbox();
    else loadPrefs();
  }, [tab, loadInbox, loadPrefs]);

  const handleMarkRead = async (id) => {
    try {
      await markNotificationRead(id);
      await loadInbox();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleMarkAll = async () => {
    try {
      await markAllNotificationsRead();
      setNotice('All notifications marked as read.');
      await loadInbox();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleArchive = async (id) => {
    try {
      await archiveNotification(id);
      await loadInbox();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleTogglePref = async (category, nextVal) => {
    setError('');
    setNotice('');
    try {
      const updated = await updateNotificationPreferences([{ category, enabled: nextVal }]);
      setPrefs(updated);
      setNotice('Notification preference updated.');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <DashboardLayout unreadNotifications={data?.unread_count || 0}>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <h1>Notification Center</h1>
            <p>Operational alerts, schedule updates, boarding confirmations, and preferences.</p>
          </div>
          <div className="ctms-ops-actions">
            {user?.role === 'ADMIN' && (
              <Button to="/admin/notifications/announcements" variant="outline" size="sm">
                <Megaphone size={15} /> Manage Announcements
              </Button>
            )}
            {tab === 'inbox' && (
              <Button size="sm" onClick={handleMarkAll}>
                <CheckCheck size={15} /> Mark All Read
              </Button>
            )}
          </div>
        </div>

        <div className="ctms-ops-tabs">
          <button
            type="button"
            className={`ctms-ops-tab${tab === 'inbox' ? ' ctms-ops-tab--active' : ''}`}
            onClick={() => setTab('inbox')}
          >
            Inbox ({data?.unread_count ?? 0} unread)
          </button>
          <button
            type="button"
            className={`ctms-ops-tab${tab === 'preferences' ? ' ctms-ops-tab--active' : ''}`}
            onClick={() => setTab('preferences')}
          >
            Notification Preferences
          </button>
        </div>

        {notice && <div className="ctms-trk-notice-ok" role="status">{notice}</div>}
        {error && <ErrorState message={error} />}

        {tab === 'inbox' ? (
          <>
            <Card>
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  style={{ border: '1px solid var(--color-border)', borderRadius: '8px', padding: '0.5rem 0.75rem', background: 'white' }}
                >
                  <option value="">All Categories</option>
                  <option value="SCHEDULE_PUBLISHED">Schedule Published</option>
                  <option value="SCHEDULE_UPDATED">Schedule Updated</option>
                  <option value="SCHEDULE_CANCELLED">Schedule Cancelled</option>
                  <option value="TRIP_DELAYED">Trip Delayed</option>
                  <option value="PASSENGER_BOARDED">Passenger Boarded</option>
                  <option value="PASSENGER_DROPPED">Passenger Dropped</option>
                  <option value="MISSED_PICKUP">Missed Pickup</option>
                  <option value="TRANSPORT_PASS_EXPIRING">Pass Expiring</option>
                  <option value="GENERAL_ANNOUNCEMENT">Announcements</option>
                  <option value="OPERATIONAL_ALERT">Operational Alerts</option>
                </select>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.88rem', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={unreadOnly}
                    onChange={(e) => setUnreadOnly(e.target.checked)}
                  />
                  Unread only
                </label>
              </div>
            </Card>

            {loading ? (
              <LoadingSpinner label="Loading notifications..." />
            ) : !data?.items?.length ? (
              <Card>
                <EmptyState
                  icon={Bell}
                  title="No notifications"
                  description="You are all caught up on campus transport alerts and updates."
                />
              </Card>
            ) : (
              <div className="ctms-ops-list">
                {data.items.map((n) => (
                  <div
                    key={n.id}
                    className={`ctms-ops-notif-card${!n.is_read ? ' ctms-ops-notif-card--unread' : ''}`}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.3rem' }}>
                        <Badge tone={n.is_read ? 'neutral' : 'info'}>
                          {n.category || n.notification_type}
                        </Badge>
                        <small style={{ color: 'var(--color-text-muted)' }}>
                          {new Date(n.created_at).toLocaleString()}
                        </small>
                      </div>
                      <strong style={{ color: 'var(--color-navy)', fontSize: '0.98rem' }}>{n.title}</strong>
                      <p style={{ color: 'var(--color-text)', marginTop: '0.25rem', fontSize: '0.9rem' }}>
                        {n.message}
                      </p>
                    </div>
                    <div className="ctms-ops-actions">
                      {!n.is_read && (
                        <Button size="sm" variant="outline" onClick={() => handleMarkRead(n.id)}>
                          <Check size={14} /> Mark Read
                        </Button>
                      )}
                      <Button size="sm" variant="outline" onClick={() => handleArchive(n.id)} title="Archive">
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : loading ? (
          <LoadingSpinner label="Loading notification preferences..." />
        ) : (
          <Card>
            <h2 style={{ fontSize: '1.08rem', color: 'var(--color-navy)', marginBottom: '0.5rem' }}>
              Configure Your Alerts
            </h2>
            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.88rem', marginBottom: '1rem' }}>
              Critical security and cancellation alerts are mandatory by institutional policy and remain enabled.
            </p>
            <div>
              {prefs.map((pref) => (
                <div className="ctms-ops-pref-row" key={pref.category}>
                  <div>
                    <strong style={{ color: 'var(--color-navy)' }}>{pref.label}</strong>
                    <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                      {pref.category}
                      {pref.mandatory ? ' · Mandatory policy alert' : ''}
                    </div>
                  </div>
                  {pref.mandatory ? (
                    <Badge tone="info">
                      <Lock size={12} style={{ marginRight: '0.25rem' }} /> Required
                    </Badge>
                  ) : (
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        style={{ width: '18px', height: '18px' }}
                        checked={pref.enabled}
                        onChange={(e) => handleTogglePref(pref.category, e.target.checked)}
                      />
                      {pref.enabled ? 'Enabled' : 'Disabled'}
                    </label>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}
      </section>
    </DashboardLayout>
  );
}
