import { Bus, Download, Printer } from 'lucide-react';
import Button from '../ui/Button';
import TransportStatusBadge from './TransportStatusBadge';
import { getUserInitials } from '../../config/navigation';
import './transport.css';

export default function DigitalPassCard({ pass, showActions = true }) {
  if (!pass) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadHtml = () => {
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>AITAM Transport Pass - ${pass.pass_number}</title>
<style>
  body { font-family: Inter, Segoe UI, Arial, sans-serif; background: #F5F7FB; color: #172B4D; padding: 24px; }
  .card { max-width: 680px; margin: 0 auto; background: #fff; border: 2px solid #12366B; border-radius: 16px; overflow: hidden; }
  .hdr { background: #12366B; color: #fff; padding: 18px 22px; display: flex; justify-content: space-between; align-items: center; }
  .body { padding: 20px 22px; display: flex; justify-content: space-between; gap: 20px; flex-wrap: wrap; }
  .grid { flex: 1; min-width: 260px; }
  .row { display: flex; justify-content: space-between; border-bottom: 1px solid #E6EEF8; padding: 6px 0; font-size: 14px; }
  .lbl { color: #526685; }
  .val { font-weight: 700; text-align: right; }
  .qr { text-align: center; padding: 12px; background: #F5F7FB; border-radius: 12px; border: 1px solid #D9E4F2; }
  .tok { font-family: monospace; font-size: 11px; color: #526685; word-break: break-all; max-width: 190px; margin-top: 6px; }
</style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      <div><strong>AITAM COLLEGE TRANSPORT PASS</strong><br/><small>${pass.pass_number}</small></div>
      <div><strong>${pass.status}</strong></div>
    </div>
    <div class="body">
      <div class="grid">
        <div class="row"><span class="lbl">Pass Holder</span><span class="val">${pass.holder_name}</span></div>
        <div class="row"><span class="lbl">Category / ID</span><span class="val">${pass.applicant_type} · ${pass.registration_or_employee_id || '—'}</span></div>
        <div class="row"><span class="lbl">Department</span><span class="val">${pass.department || '—'}</span></div>
        <div class="row"><span class="lbl">Route</span><span class="val">${pass.route_code} — ${pass.route_name}</span></div>
        <div class="row"><span class="lbl">Boarding Stop</span><span class="val">${pass.boarding_stop_name}</span></div>
        <div class="row"><span class="lbl">Drop-off Stop</span><span class="val">${pass.dropoff_stop_name || 'Campus Destination'}</span></div>
        <div class="row"><span class="lbl">Schedule &amp; Seat</span><span class="val">${pass.schedule_code} (${pass.departure_time}) · Seat #${pass.seat_number || '—'}</span></div>
        <div class="row"><span class="lbl">Validity</span><span class="val">${pass.valid_from} to ${pass.valid_until}</span></div>
      </div>
      <div class="qr">
        ${pass.qr_svg || ''}
        <div class="tok">${pass.verification_token || pass.pass_number}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pass.pass_number}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="ctms-pass-card">
      <div className="ctms-pass-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <Bus size={24} aria-hidden="true" />
          <div>
            <h2>AITAM Digital Transport Pass</h2>
            <small>{pass.pass_number}</small>
          </div>
        </div>
        <TransportStatusBadge status={pass.status} />
      </div>

      <div className="ctms-pass-body">
        <div>
          <div className="ctms-pass-identity">
            <div className="ctms-pass-avatar" aria-hidden="true">
              {pass.holder_photo ? (
                <img src={pass.holder_photo} alt={pass.holder_name} />
              ) : (
                getUserInitials(pass.holder_name)
              )}
            </div>
            <div>
              <h3 style={{ margin: 0, color: 'var(--color-navy)', fontSize: '1.1rem' }}>
                {pass.holder_name}
              </h3>
              <p style={{ margin: '0.15rem 0 0', color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>
                {pass.applicant_type} &bull; {pass.registration_or_employee_id || '—'} &bull; {pass.department || '—'}
              </p>
            </div>
          </div>

          <dl className="ctms-tp-dl">
            <div>
              <dt>Route</dt>
              <dd>{pass.route_code} — {pass.route_name}</dd>
            </div>
            <div>
              <dt>Boarding Stop</dt>
              <dd>{pass.boarding_stop_name}</dd>
            </div>
            <div>
              <dt>Drop-off Stop</dt>
              <dd>{pass.dropoff_stop_name || 'Campus / Route Destination'}</dd>
            </div>
            <div>
              <dt>Schedule &amp; Vehicle</dt>
              <dd>
                {pass.schedule_code} ({pass.departure_time}) &bull; {pass.vehicle_registration}
              </dd>
            </div>
            <div>
              <dt>Allocated Seat</dt>
              <dd>{pass.seat_number ? `Seat #${pass.seat_number}` : 'General'}</dd>
            </div>
            <div>
              <dt>Validity Period</dt>
              <dd>{pass.valid_from} to {pass.valid_until}</dd>
            </div>
          </dl>
        </div>

        <div className="ctms-pass-qr">
          {pass.qr_svg ? (
            <div
              className="ctms-pass-qr-svg"
              dangerouslySetInnerHTML={{ __html: pass.qr_svg }}
            />
          ) : (
            <div style={{ padding: '1rem', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
              QR Unavailable
            </div>
          )}
          <small style={{ fontWeight: 700, color: 'var(--color-navy)' }}>Verification Token</small>
          <span className="ctms-pass-token">{pass.verification_token || pass.pass_number}</span>
        </div>
      </div>

      {showActions && (
        <div className="ctms-pass-footer ctms-no-print">
          <small style={{ color: 'var(--color-text-muted)' }}>
            Issued {pass.issued_at ? new Date(pass.issued_at).toLocaleDateString() : '—'}
          </small>
          <div className="ctms-tp-actions">
            <Button size="sm" variant="outline" onClick={handlePrint}>
              <Printer size={15} aria-hidden="true" />
              Print Pass
            </Button>
            <Button size="sm" onClick={handleDownloadHtml}>
              <Download size={15} aria-hidden="true" />
              Download Pass
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
