import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, QrCode, ShieldAlert } from 'lucide-react';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import TransportStatusBadge from '../../../components/transport/TransportStatusBadge';
import { verifyAdminPassToken } from '../../../services/transportService';
import '../../../components/transport/transport.css';

export default function AdminPassVerify() {
  const navigate = useNavigate();
  const [token, setToken] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [verifying, setVerifying] = useState(false);

  const handleVerify = async (e) => {
    e.preventDefault();
    if (!token.trim() || verifying) return;
    setVerifying(true);
    setError('');
    try {
      const data = await verifyAdminPassToken(token.trim());
      setResult(data);
    } catch (err) {
      setError(err.message);
      setResult(null);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <DashboardLayout>
      <section className="ctms-tp-page">
        <div className="ctms-tp-heading">
          <div>
            <button
              type="button"
              className="ctms-tp-back"
              onClick={() => navigate('/admin/transport-passes')}
            >
              <ArrowLeft size={16} /> Back to Transport Passes
            </button>
            <h1>Verify Transport Pass</h1>
            <p>Scan a pass QR code (with a barcode scanner) or enter the pass verification token.</p>
          </div>
        </div>

        <Card>
          <form className="ctms-tp-form" onSubmit={handleVerify}>
            <label className="ctms-tp-field">
              <span>Pass Verification Token *</span>
              <input
                name="token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Scan QR or paste CTMS-... verification token"
                autoFocus
              />
            </label>
            <div className="ctms-tp-actions" style={{ justifyContent: 'flex-end' }}>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setToken('');
                  setResult(null);
                  setError('');
                }}
              >
                Clear
              </Button>
              <Button type="submit" disabled={verifying || !token.trim()}>
                <QrCode size={16} /> {verifying ? 'Verifying...' : 'Verify Pass'}
              </Button>
            </div>
          </form>
        </Card>

        {error && <div className="ctms-tp-notice-err" role="alert">{error}</div>}

        {result && (
          <Card>
            <div
              className={result.valid ? 'ctms-tp-notice-ok' : 'ctms-tp-notice-err'}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                marginBottom: result.pass ? '1rem' : 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                {result.valid ? <CheckCircle2 size={20} /> : <ShieldAlert size={20} />}
                <div>
                  <strong>{result.valid ? 'VALID ACTIVE PASS' : `INVALID / ${result.status}`}</strong>
                  <div>{result.message}</div>
                </div>
              </div>
              <TransportStatusBadge status={result.status} />
            </div>

            {result.pass && (
              <dl className="ctms-tp-dl">
                <div><dt>Pass Number</dt><dd>{result.pass.pass_number}</dd></div>
                <div><dt>Pass Holder</dt><dd>{result.pass.holder_name} ({result.pass.applicant_type})</dd></div>
                <div><dt>Registration / Employee ID</dt><dd>{result.pass.registration_or_employee_id || '—'}</dd></div>
                <div><dt>Route</dt><dd>{result.pass.route_code} — {result.pass.route_name}</dd></div>
                <div><dt>Boarding Stop</dt><dd>{result.pass.boarding_stop_name}</dd></div>
                <div><dt>Schedule &amp; Seat</dt><dd>{result.pass.schedule_code} · Seat #{result.pass.seat_number || '—'}</dd></div>
                <div><dt>Validity Dates</dt><dd>{result.pass.valid_from} to {result.pass.valid_until}</dd></div>
                <div><dt>Pass Status</dt><dd><TransportStatusBadge status={result.pass.status} /></dd></div>
              </dl>
            )}
          </Card>
        )}
      </section>
    </DashboardLayout>
  );
}
