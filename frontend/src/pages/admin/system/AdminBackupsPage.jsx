import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Database } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import DataTable from '../../../components/common/DataTable';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import StatusBadge from '../../../components/dashboard/StatusBadge';
import {
  getSystemBackups,
  recordSystemBackup,
  verifySystemBackup,
} from '../../../services/adminSystemService';
import '../../../components/operations/operations.css';

export default function AdminBackupsPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({
    backup_label: '',
    backup_type: 'MANUAL',
    storage_location: '',
    retention_days: 30,
    checksum_sha256: '',
    encrypted: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await getSystemBackups();
      setItems(list || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleRecord = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await recordSystemBackup(form);
      setForm({
        backup_label: '',
        backup_type: 'MANUAL',
        storage_location: '',
        retention_days: 30,
        checksum_sha256: '',
        encrypted: true,
      });
      setNotice('Backup metadata recorded. Perform pg_restore verification on staging before marking VERIFIED.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleVerify = async (id) => {
    setError('');
    try {
      await verifySystemBackup(id, { status: 'VERIFIED', notes: 'Restore check confirmed by administrator' });
      setNotice('Backup marked as VERIFIED.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <DashboardLayout>
      <section className="ctms-ops-page">
        <div className="ctms-ops-heading">
          <div>
            <button type="button" className="ctms-tp-back" onClick={() => navigate('/admin/system')}>
              <ArrowLeft size={16} /> Back to System Control Panel
            </button>
            <h1>PostgreSQL Backups &amp; Recovery Readiness</h1>
            <p>Metadata ledger for off-host encrypted PostgreSQL backups and restore tests.</p>
          </div>
        </div>

        <div className="ctms-trk-notice-warn">
          <strong>Security Policy:</strong> Raw PostgreSQL dump files and database credentials are never exposed through the web browser. Run <code>scripts/backup-postgres.ps1</code> or <code>scripts/backup-postgres.sh</code> on your database/backup host and record verified snapshots below.
        </div>

        {notice && <div className="ctms-trk-notice-ok" role="status">{notice}</div>}
        {error && <ErrorState message={error} />}

        <Card>
          <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Database size={18} /> Log Off-Host Backup Snapshot
          </h2>
          <form onSubmit={handleRecord} style={{ display: 'grid', gap: '0.85rem' }}>
            <div className="ctms-ops-grid">
              <label>
                Backup Label *
                <input
                  value={form.backup_label}
                  onChange={(e) => setForm((p) => ({ ...p, backup_label: e.target.value }))}
                  placeholder="e.g., ctms_prod_2026_12_21"
                  required
                />
              </label>
              <label>
                Backup Type
                <select value={form.backup_type} onChange={(e) => setForm((p) => ({ ...p, backup_type: e.target.value }))}>
                  <option value="MANUAL">MANUAL</option>
                  <option value="SCHEDULED">SCHEDULED</option>
                  <option value="PRE_MIGRATION">PRE_MIGRATION</option>
                </select>
              </label>
              <label>
                External Storage Location *
                <input
                  value={form.storage_location}
                  onChange={(e) => setForm((p) => ({ ...p, storage_location: e.target.value }))}
                  placeholder="e.g., s3://aitam-ctms-backups/2026-12/"
                  required
                />
              </label>
              <label>
                SHA-256 Checksum (Optional)
                <input
                  value={form.checksum_sha256}
                  onChange={(e) => setForm((p) => ({ ...p, checksum_sha256: e.target.value }))}
                  placeholder="SHA-256 digest"
                />
              </label>
            </div>
            <div className="ctms-ops-actions" style={{ justifyContent: 'flex-end' }}>
              <Button type="submit">Record Backup Metadata</Button>
            </div>
          </form>
        </Card>

        <Card>
          <h2 style={{ fontSize: '1.05rem', color: 'var(--color-navy)', marginBottom: '0.75rem' }}>
            Backup Verification Ledger
          </h2>
          {loading ? (
            <LoadingSpinner label="Loading backup records..." />
          ) : (
            <DataTable
              columns={[
                { key: 'backup_label', label: 'Label', render: (r) => <strong>{r.backup_label}</strong> },
                { key: 'backup_type', label: 'Type' },
                { key: 'storage_location', label: 'Off-Host Location' },
                { key: 'encrypted', label: 'Encrypted', render: (r) => (r.encrypted ? 'Yes' : 'No') },
                { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
                {
                  key: 'actions',
                  label: 'Verify',
                  render: (r) =>
                    r.status === 'RECORDED' ? (
                      <Button size="sm" variant="outline" onClick={() => handleVerify(r.id)}>
                        <CheckCircle2 size={14} /> Mark Verified
                      </Button>
                    ) : (
                      r.verified_at ? new Date(r.verified_at).toLocaleDateString() : '—'
                    ),
                },
              ]}
              rows={items}
              emptyTitle="No backup snapshots logged yet"
              emptyDescription="Record scheduled or pre-migration pg_dump backups here."
            />
          )}
        </Card>
      </section>
    </DashboardLayout>
  );
}
