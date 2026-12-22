import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { getNotifications, markAllNotificationsRead } from '../../services/operationsService';
import { getOrConnectTrackingSocket } from '../../services/socketService';
import './NotificationBell.css';

function getNotificationCenterPath(role) {
  const r = String(role || '').toUpperCase();
  if (r === 'ADMIN') return '/admin/notifications';
  if (r === 'DRIVER') return '/driver/notifications';
  if (r === 'STAFF') return '/staff/notifications';
  return '/student/notifications';
}

export function NotificationBell({ unreadCount: externalUnread = 0 }) {
  const { user, isAuthenticated } = useAuth();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(externalUnread);
  const [recent, setRecent] = useState([]);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    let active = true;
    getNotifications({ limit: 5 })
      .then((data) => {
        if (!active) return;
        setUnread(data.unread_count ?? 0);
        setRecent(data.items || []);
      })
      .catch(() => {});

    const socket = getOrConnectTrackingSocket();
    const onNew = (notif) => {
      setUnread((c) => c + 1);
      setRecent((prev) => [notif, ...prev].slice(0, 5));
    };
    if (socket) socket.on('notification:new', onNew);

    return () => {
      active = false;
      if (socket) socket.off('notification:new', onNew);
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!open) return undefined;
    const handleClickOutside = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleMarkAll = async () => {
    try {
      await markAllNotificationsRead();
      setUnread(0);
      setRecent((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch {
      // ignore
    }
  };

  const displayUnread = Math.max(unread, externalUnread);

  return (
    <div className="ctms-notif" ref={wrapRef}>
      <button
        type="button"
        className="ctms-notif__btn"
        aria-label={
          displayUnread > 0
            ? `Notifications (${displayUnread} unread)`
            : 'Notifications (no unread messages)'
        }
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <Bell size={19} aria-hidden="true" />
        {displayUnread > 0 && (
          <span className="ctms-notif__badge" aria-hidden="true">
            {displayUnread > 9 ? '9+' : displayUnread}
          </span>
        )}
      </button>

      {open && (
        <div className="ctms-notif__panel" role="region" aria-label="Notifications popover">
          <div className="ctms-notif__header">
            <span>Notifications</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--color-text-muted)' }}>
                {displayUnread} unread
              </span>
              {displayUnread > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAll}
                  title="Mark all read"
                  style={{ border: 0, background: 'none', color: 'var(--color-primary)', cursor: 'pointer', padding: 0 }}
                >
                  <CheckCheck size={16} />
                </button>
              )}
            </div>
          </div>
          <div className="ctms-notif__body" style={{ display: 'grid', gap: '0.55rem' }}>
            {recent.length ? (
              recent.map((n) => (
                <div
                  key={n.id}
                  style={{
                    borderBottom: '1px solid var(--color-border-subtle)',
                    paddingBottom: '0.45rem',
                    fontSize: '0.82rem',
                  }}
                >
                  <strong style={{ color: 'var(--color-navy)', display: 'block' }}>{n.title}</strong>
                  <span style={{ color: 'var(--color-text-muted)' }}>{n.message}</span>
                </div>
              ))
            ) : (
              <span>No new notifications right now.</span>
            )}
            <Link
              to={getNotificationCenterPath(user?.role)}
              onClick={() => setOpen(false)}
              style={{ fontWeight: 700, fontSize: '0.82rem', marginTop: '0.2rem' }}
            >
              Open Notification Center &rarr;
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

export default NotificationBell;
