import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Megaphone, Send } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import DataTable from '../../../components/common/DataTable';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import ConfirmationDialog from '../../../components/common/ConfirmationDialog';
import StatusBadge from '../../../components/dashboard/StatusBadge';
import { getTransportOptions } from '../../../services/transportService';
import {
  createAdminAnnouncement,
  getAdminAnnouncements,
  publishAdminAnnouncement,
} from '../../../services/operationsService';
import '../../../components/operations/operations.css';

export default function AdminAnnouncementsPage() {
  const navigate = useNavigate();
  const [routes, setRoutes] = useState([]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [publishTarget, setPublishTarget] = useState(null);

  const [form, setForm] = useState({
    title: '',
    message: '',
    target_roles: ['STUDENT', 'STAFF'],
    target_departments: '',
    target_route_id: '',
    scheduled_for: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [annData, opts] = await Promise.all([
        getAdminAnnouncements({ limit: 30 }),
        getTransportOptions().catch(() => ({ routes: [] })),
      ]);
      setItems(annData?.items || []);
      setRoutes(opts?.routes || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggleRole = (role) => {
    setForm((prev) => ({
      ...prev,
      target_roles: prev.target_roles.includes(role)
        ? prev.target_roles.filter((r) => r !== role)
        : [...prev.target_roles, role],
    }));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const created = await createAdminAnnouncement({
        title: form.title,
        message: form.message,
        target_roles: form.target_roles,
        target_departments: form.target_departments
          ? form.target_departments.split(',').map((s) => s.trim()).filter(Boolean)
          : null,
        target_route_id: form.target_route_id || null,
        scheduled_for: form.scheduled_for || null,
      });
      setForm({
        title: '',
        message: '',
        target_roles: ['STUDENT', 'STAFF'],
        target_departments: '',
        target_route_id: '',
        scheduled_for: '',
      });
      setNotice(`Announcement "${created.title}" saved as ${created.status}.`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleConfirmPublish = async () => {
    if (!publishTarget) return;
    setError('');
    setNotice('');
    try {
      const pub = await publishAdminAnnouncement(publishTarget.id);
      setPublishTarget(null);
      setNotice(`Announcement published to ${pub.recipient_count} recipient(s).`);
      await load();
    } catch (err) {
      setError(err.message);
      setPublishTarget(null);
    }
  };

  return (
    <DashboardLayout>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <button type="button" className="ctms-tp-back" onClick={() => navigate('/admin/notifications')}>
              <ArrowLeft size={16} /> Back to Notification Center
            </button>
            <h1>Transport Announcements</h1>
            <p>Create, target, schedule, and publish institutional transportation announcements.</p>
          </div>
        </div>

        {notice && <div className="ctms-trk-notice-ok" role="status">{notice}</div>}
        {error && <ErrorState message={error} />}

        <Card>
          <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Megaphone size={18} /> Compose Announcement
          </h2>
          <form onSubmit={handleCreate} style={{ display: 'grid', gap: '0.9rem' }}>
            <div className="ctms-ops-grid">
              <label>
                Title *
                <input
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g., Campus Bus Timing Update for Exam Week"
                  required
                />
              </label>

              <label>
                Schedule Publication (Optional)
                <input
                  type="datetime-local"
                  value={form.scheduled_for}
                  onChange={(e) => setForm((p) => ({ ...p, scheduled_for: e.target.value }))}
                />
              </label>

              <label>
                Target Departments (Optional comma-separated)
                <input
                  value={form.target_departments}
                  onChange={(e) => setForm((p) => ({ ...p, target_departments: e.target.value }))}
                  placeholder="e.g., CSE, ECE"
                />
              </label>

              <label>
                Target Route Group (Optional)
                <select
                  value={form.target_route_id}
                  onChange={(e) => setForm((p) => ({ ...p, target_route_id: e.target.value }))}
                >
                  <option value="">All Routes</option>
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.route_code} — {r.route_name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <strong style={{ fontSize: '0.86rem', color: 'var(--color-navy)' }}>Target Audience Roles *</strong>
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.4rem' }}>
                {['STUDENT', 'STAFF', 'DRIVER', 'ADMIN'].map((role) => (
                  <label key={role} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={form.target_roles.includes(role)}
                      onChange={() => toggleRole(role)}
                    />
                    {role}
                  </label>
                ))}
              </div>
            </div>

            <label className="ctms-ops-field">
              <span>Message *</span>
              <textarea
                rows="3"
                value={form.message}
                onChange={(e) => setForm((p) => ({ ...p, message: e.target.value }))}
                placeholder="Write the announcement details..."
                required
              />
            </label>

            <div className="ctms-ops-actions" style={{ justifyContent: 'flex-end' }}>
              <Button type="submit">Save Announcement</Button>
            </div>
          </form>
        </Card>

        <Card>
          <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
            Announcement History
          </h2>
          {loading ? (
            <LoadingSpinner label="Loading announcements..." />
          ) : (
            <DataTable
              columns={[
                { key: 'title', label: 'Title', render: (r) => <strong>{r.title}</strong> },
                { key: 'target_roles', label: 'Target Roles', render: (r) => r.target_roles?.join(', ') },
                { key: 'recipient_count', label: 'Recipients', render: (r) => r.recipient_count ?? 0 },
                { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (r) =>
                    ['DRAFT', 'SCHEDULED'].includes(r.status) ? (
                      <Button size="sm" onClick={() => setPublishTarget(r)}>
                        <Send size={14} /> Publish Now
                      </Button>
                    ) : (
                      r.published_at ? new Date(r.published_at).toLocaleDateString() : '—'
                    ),
                },
              ]}
              rows={items}
              emptyTitle="No announcements yet"
              emptyDescription="Compose an announcement above to notify students, staff, or drivers."
            />
          )}
        </Card>

        <ConfirmationDialog
          open={Boolean(publishTarget)}
          title="Confirm Announcement Publication"
          message={`Publish "${publishTarget?.title}" to ${publishTarget?.target_roles?.join(', ')}? Notifications will be delivered immediately.`}
          confirmLabel="Publish Announcement"
          onCancel={() => setPublishTarget(null)}
          onConfirm={handleConfirmPublish}
        />
      </section>
    </DashboardLayout>
  );
}
