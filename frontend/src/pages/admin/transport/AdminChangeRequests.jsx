import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Button from '../../../components/ui/Button';
import DataTable from '../../../components/common/DataTable';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import ConfirmationDialog from '../../../components/common/ConfirmationDialog';
import TransportStatusBadge from '../../../components/transport/TransportStatusBadge';
import {
  approveAdminChangeRequest,
  getAdminChangeRequests,
  rejectAdminChangeRequest,
} from '../../../services/transportService';
import '../../../components/transport/transport.css';

export default function AdminChangeRequests() {
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState(null); // { row, mode: 'approve' | 'reject' }
  const [adminNotes, setAdminNotes] = useState('');
  const [processing, setProcessing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getAdminChangeRequests({ status, search, page, limit: 15 });
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [status, search, page]);

  useEffect(() => {
    const timer = window.setTimeout(load, 250);
    return () => window.clearTimeout(timer);
  }, [load]);

  const handleConfirm = async () => {
    if (!dialog || processing) return;
    setProcessing(true);
    setError('');
    setNotice('');
    try {
      if (dialog.mode === 'approve') {
        await approveAdminChangeRequest(dialog.row.id, adminNotes);
        setNotice(`Change request for ${dialog.row.applicant_name} approved and new pass issued.`);
      } else {
        await rejectAdminChangeRequest(dialog.row.id, adminNotes);
        setNotice(`Change request for ${dialog.row.applicant_name} rejected.`);
      }
      setDialog(null);
      setAdminNotes('');
      await load();
    } catch (err) {
      setError(err.message);
      setDialog(null);
    } finally {
      setProcessing(false);
    }
  };

  const columns = [
    {
      key: 'applicant_name',
      label: 'Passenger',
      render: (r) => (
        <div>
          <strong>{r.applicant_name}</strong>
          <div style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
            {r.passenger_code} · {r.applicant_type}
          </div>
        </div>
      ),
    },
    {
      key: 'current',
      label: 'Current Assignment',
      render: (r) => `${r.current_route_code} · ${r.current_boarding_stop_name} (${r.current_schedule_code})`,
    },
    {
      key: 'requested',
      label: 'Requested Change',
      render: (r) => `${r.requested_route_code} · ${r.requested_boarding_stop_name} (${r.requested_schedule_code})`,
    },
    { key: 'reason', label: 'Reason' },
    { key: 'status', label: 'Status', render: (r) => <TransportStatusBadge status={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) =>
        r.status === 'PENDING' ? (
          <div className="ctms-tp-table-actions">
            <button
              type="button"
              title="Approve Change"
              onClick={() => setDialog({ row: r, mode: 'approve' })}
            >
              <CheckCircle2 size={15} />
            </button>
            <button
              type="button"
              title="Reject Change"
              onClick={() => setDialog({ row: r, mode: 'reject' })}
            >
              <XCircle size={15} />
            </button>
          </div>
        ) : (
          '—'
        ),
    },
  ];

  return (
    <DashboardLayout>
      <section className="ctms-tp-page">
        <div className="ctms-tp-heading">
          <div>
            <h1>Transport Change Requests</h1>
            <p>Review route, stop, and schedule change requests with automated capacity checks.</p>
          </div>
        </div>

        {notice && <div className="ctms-tp-notice-ok" role="status">{notice}</div>}
        {error && <div className="ctms-tp-notice-err" role="alert">{error}</div>}

        <div className="ctms-tp-panel">
          <div className="ctms-tp-filters">
            <input
              placeholder="Search applicant, passenger ID, route..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>

          {loading ? (
            <LoadingSpinner label="Loading change requests..." />
          ) : (
            <DataTable
              columns={columns}
              rows={result?.items || []}
              emptyTitle="No change requests found"
              emptyDescription="Student and staff route/stop change requests will appear here."
            />
          )}
        </div>

        <ConfirmationDialog
          open={Boolean(dialog)}
          title={dialog?.mode === 'approve' ? 'Approve Change Request' : 'Reject Change Request'}
          message={
            dialog?.mode === 'approve'
              ? `Approve change for ${dialog?.row?.applicant_name} to ${dialog?.row?.requested_route_code} (${dialog?.row?.requested_boarding_stop_name})? This preserves old allocation history, revokes the old pass, and issues a replacement pass.`
              : `Reject change request from ${dialog?.row?.applicant_name}? Please enter a reason.`
          }
          confirmLabel={dialog?.mode === 'approve' ? 'Approve & Reissue Pass' : 'Reject Request'}
          confirmVariant={dialog?.mode === 'reject' ? 'danger' : 'primary'}
          isProcessing={processing}
          onCancel={() => setDialog(null)}
          onConfirm={handleConfirm}
        >
          <div style={{ padding: '0.75rem 1.25rem 0' }}>
            <textarea
              className="ctms-tp-dialog-input"
              rows="2"
              value={adminNotes}
              onChange={(e) => setAdminNotes(e.target.value)}
              placeholder={dialog?.mode === 'reject' ? 'Rejection reason (required)' : 'Optional admin notes'}
            />
          </div>
        </ConfirmationDialog>
      </section>
    </DashboardLayout>
  );
}
