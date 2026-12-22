import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, PauseCircle, PlayCircle, UserX } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import DataTable from '../../../components/common/DataTable';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import ConfirmationDialog from '../../../components/common/ConfirmationDialog';
import StatusBadge from '../../../components/dashboard/StatusBadge';
import {
  getSystemUsers,
  resetSystemUserPassword,
  updateSystemUserStatus,
} from '../../../services/adminSystemService';
import '../../../components/operations/operations.css';

export default function AdminUsersPage() {
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ search: '', role: '', status: '' });
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState(null); // { user, mode: 'ACTIVE'|'SUSPENDED'|'DEACTIVATED'|'RESET' }
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getSystemUsers({ ...filters, page, limit: 15 });
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    const t = window.setTimeout(load, 250);
    return () => window.clearTimeout(t);
  }, [load]);

  const handleConfirm = async () => {
    if (!dialog) return;
    setError('');
    setNotice('');
    try {
      if (dialog.mode === 'RESET') {
        const res = await resetSystemUserPassword(dialog.user.id);
        setNotice(res.message);
      } else {
        await updateSystemUserStatus(dialog.user.id, { account_status: dialog.mode, reason });
        setNotice(`Account for ${dialog.user.full_name} updated to ${dialog.mode}.`);
      }
      setDialog(null);
      setReason('');
      await load();
    } catch (err) {
      setError(err.message);
      setDialog(null);
    }
  };

  const columns = [
    {
      key: 'full_name',
      label: 'User',
      render: (r) => (
        <div>
          <strong>{r.full_name}</strong>
          <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
            {r.email} · {r.institutional_id || '—'}
          </div>
        </div>
      ),
    },
    { key: 'role', label: 'Role' },
    { key: 'department', label: 'Department', render: (r) => r.department || '—' },
    { key: 'account_status', label: 'Status', render: (r) => <StatusBadge status={r.account_status || 'ACTIVE'} /> },
    {
      key: 'last_login_at',
      label: 'Last Login',
      render: (r) => (r.last_login_at ? new Date(r.last_login_at).toLocaleString() : 'Never'),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="ctms-tp-table-actions">
          {r.account_status !== 'ACTIVE' && (
            <button type="button" title="Restore Active" onClick={() => setDialog({ user: r, mode: 'ACTIVE' })}>
              <PlayCircle size={15} />
            </button>
          )}
          {r.account_status === 'ACTIVE' && (
            <button type="button" title="Suspend" onClick={() => setDialog({ user: r, mode: 'SUSPENDED' })}>
              <PauseCircle size={15} />
            </button>
          )}
          {r.account_status !== 'DEACTIVATED' && (
            <button type="button" title="Deactivate" onClick={() => setDialog({ user: r, mode: 'DEACTIVATED' })}>
              <UserX size={15} />
            </button>
          )}
          <button type="button" title="Trigger Password Reset" onClick={() => setDialog({ user: r, mode: 'RESET' })}>
            <KeyRound size={15} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <button type="button" className="ctms-tp-back" onClick={() => navigate('/admin/system')}>
              <ArrowLeft size={16} /> Back to System Control Panel
            </button>
            <h1>User Administration</h1>
            <p>Manage registered student, staff, driver, and administrator accounts securely.</p>
          </div>
        </div>

        {notice && <div className="ctms-trk-notice-ok" role="status">{notice}</div>}
        {error && <ErrorState message={error} onRetry={load} />}

        <Card>
          <div className="ctms-tp-filters">
            <input
              placeholder="Search name, email, phone, reg/emp ID..."
              value={filters.search}
              onChange={(e) => {
                setFilters((p) => ({ ...p, search: e.target.value }));
                setPage(1);
              }}
            />
            <select
              value={filters.role}
              onChange={(e) => {
                setFilters((p) => ({ ...p, role: e.target.value }));
                setPage(1);
              }}
            >
              <option value="">All Roles</option>
              <option value="ADMIN">ADMIN</option>
              <option value="STUDENT">STUDENT</option>
              <option value="STAFF">STAFF</option>
              <option value="DRIVER">DRIVER</option>
            </select>
            <select
              value={filters.status}
              onChange={(e) => {
                setFilters((p) => ({ ...p, status: e.target.value }));
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="SUSPENDED">SUSPENDED</option>
              <option value="DEACTIVATED">DEACTIVATED</option>
            </select>
          </div>

          {loading ? (
            <LoadingSpinner label="Loading user accounts..." />
          ) : (
            <>
              <DataTable columns={columns} rows={result?.items || []} emptyTitle="No users found" />
              {result?.pagination?.total_pages > 1 && (
                <div className="ctms-tp-pagination">
                  <Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                    Previous
                  </Button>
                  <span>Page {page} of {result.pagination.total_pages}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page >= result.pagination.total_pages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              )}
            </>
          )}
        </Card>

        <ConfirmationDialog
          open={Boolean(dialog)}
          title={dialog?.mode === 'RESET' ? 'Initiate Password Reset' : `Set Account Status: ${dialog?.mode}`}
          message={
            dialog?.mode === 'RESET'
              ? `Revoke active sessions and generate a single-use password reset link for ${dialog?.user?.email}?`
              : `Update ${dialog?.user?.full_name} (${dialog?.user?.email}) to ${dialog?.mode}?`
          }
          confirmLabel="Confirm"
          confirmVariant={dialog?.mode === 'DEACTIVATED' ? 'danger' : 'primary'}
          onCancel={() => setDialog(null)}
          onConfirm={handleConfirm}
        >
          {dialog?.mode !== 'RESET' && (
            <div style={{ padding: '0.75rem 1.25rem 0' }}>
              <input
                className="ctms-tp-dialog-input"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason or note (optional)"
              />
            </div>
          )}
        </ConfirmationDialog>
      </section>
    </DashboardLayout>
  );
}
