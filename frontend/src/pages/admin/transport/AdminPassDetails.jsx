import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, PauseCircle } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import ConfirmationDialog from '../../../components/common/ConfirmationDialog';
import DigitalPassCard from '../../../components/transport/DigitalPassCard';
import {
  getAdminPass,
  revokeAdminPass,
  suspendAdminPass,
} from '../../../services/transportService';
import '../../../components/transport/transport.css';

export default function AdminPassDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [pass, setPass] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState(null); // 'suspend' | 'revoke'
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getAdminPass(id);
      setPass(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleConfirm = async () => {
    setError('');
    setNotice('');
    try {
      const updated =
        dialog === 'suspend'
          ? await suspendAdminPass(id, reason)
          : await revokeAdminPass(id, reason);
      setPass(updated);
      setDialog(null);
      setReason('');
      setNotice(`Pass ${updated.pass_number} ${dialog === 'suspend' ? 'suspended' : 'revoked'}.`);
    } catch (err) {
      setError(err.message);
      setDialog(null);
    }
  };

  return (
    <DashboardLayout>
      <section className="ctms-tp-page">
        {loading ? (
          <LoadingSpinner label="Loading pass details..." />
        ) : error && !pass ? (
          <ErrorState message={error} onRetry={load} />
        ) : (
          pass && (
            <>
              <div className="ctms-tp-heading ctms-no-print">
                <div>
                  <button
                    type="button"
                    className="ctms-tp-back"
                    onClick={() => navigate('/admin/transport-passes')}
                  >
                    <ArrowLeft size={16} /> Back to Transport Passes
                  </button>
                  <h1>{pass.pass_number}</h1>
                  <p>{pass.holder_name} · {pass.applicant_type}</p>
                </div>
                <div className="ctms-tp-actions">
                  {pass.stored_status === 'ACTIVE' && (
                    <Button size="sm" variant="outline" onClick={() => setDialog('suspend')}>
                      <PauseCircle size={15} /> Suspend Pass
                    </Button>
                  )}
                  {pass.stored_status !== 'REVOKED' && (
                    <Button size="sm" variant="danger" onClick={() => setDialog('revoke')}>
                      <Ban size={15} /> Revoke Pass
                    </Button>
                  )}
                </div>
              </div>

              {notice && <div className="ctms-tp-notice-ok" role="status">{notice}</div>}
              {error && <div className="ctms-tp-notice-err" role="alert">{error}</div>}
              {pass.status_reason && (
                <div className="ctms-tp-notice-warn">
                  <strong>Status Note:</strong> {pass.status_reason}
                </div>
              )}

              <DigitalPassCard pass={pass} showActions />

              <ConfirmationDialog
                open={Boolean(dialog)}
                title={dialog === 'suspend' ? 'Suspend Transport Pass' : 'Revoke Transport Pass'}
                message={
                  dialog === 'suspend'
                    ? `Temporarily suspend pass ${pass.pass_number}?`
                    : `Permanently revoke pass ${pass.pass_number}? A revoked pass cannot be used for boarding.`
                }
                confirmLabel={dialog === 'suspend' ? 'Suspend Pass' : 'Revoke Pass'}
                confirmVariant="danger"
                onCancel={() => setDialog(null)}
                onConfirm={handleConfirm}
              >
                <div style={{ padding: '0.75rem 1.25rem 0' }}>
                  <input
                    className="ctms-tp-dialog-input"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Reason (recommended)"
                  />
                </div>
              </ConfirmationDialog>
            </>
          )
        )}
      </section>
    </DashboardLayout>
  );
}
