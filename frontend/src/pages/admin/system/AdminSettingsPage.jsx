import { useEffect, useState } from 'react';
import { ArrowLeft, Save } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import { getSystemSettings, updateSystemSettings } from '../../../services/adminSystemService';
import '../../../components/operations/operations.css';

export default function AdminSettingsPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    getSystemSettings()
      .then(setForm)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form || saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const updated = await updateSystemSettings({
        college_name: form.college_name,
        institution_email: form.institution_email,
        institution_phone: form.institution_phone,
        institution_address: form.institution_address,
        default_timezone: form.default_timezone,
        academic_year: form.academic_year,
        transport_applications_open: Boolean(form.transport_applications_open),
        pass_validity_days: Number(form.pass_validity_days),
        driver_license_warning_days: Number(form.driver_license_warning_days),
        vehicle_insurance_warning_days: Number(form.vehicle_insurance_warning_days),
        default_trip_buffer_minutes: Number(form.default_trip_buffer_minutes),
        max_allowed_passenger_capacity: Number(form.max_allowed_passenger_capacity),
        attendance_grace_minutes: Number(form.attendance_grace_minutes),
        gps_stale_threshold_seconds: Number(form.gps_stale_threshold_seconds),
        maintenance_mode: Boolean(form.maintenance_mode),
        maintenance_message: form.maintenance_message,
      });
      setForm(updated);
      setNotice('System settings saved and audited.');
    } catch (err) {
      setError(err.errors?.length ? err.errors.map((x) => x.message).join(' ') : err.message);
    } finally {
      setSaving(false);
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
            <h1>System Settings</h1>
            <p>Configure institutional metadata, transport thresholds, and maintenance controls.</p>
          </div>
        </div>

        {notice && <div className="ctms-trk-notice-ok" role="status">{notice}</div>}
        {error && <ErrorState message={error} />}

        {loading || !form ? (
          <LoadingSpinner label="Loading system settings..." />
        ) : (
          <Card>
            <form onSubmit={handleSave} style={{ display: 'grid', gap: '1rem' }}>
              <div className="ctms-ops-grid">
                <label>
                  College Name
                  <input value={form.college_name || ''} onChange={(e) => setForm((p) => ({ ...p, college_name: e.target.value }))} />
                </label>
                <label>
                  Institution Email
                  <input value={form.institution_email || ''} onChange={(e) => setForm((p) => ({ ...p, institution_email: e.target.value }))} />
                </label>
                <label>
                  Institution Phone
                  <input value={form.institution_phone || ''} onChange={(e) => setForm((p) => ({ ...p, institution_phone: e.target.value }))} />
                </label>
                <label>
                  Academic Year
                  <input value={form.academic_year || ''} onChange={(e) => setForm((p) => ({ ...p, academic_year: e.target.value }))} />
                </label>
                <label>
                  Default Timezone
                  <input value={form.default_timezone || ''} onChange={(e) => setForm((p) => ({ ...p, default_timezone: e.target.value }))} />
                </label>
                <label>
                  Pass Validity (days)
                  <input type="number" value={form.pass_validity_days ?? 180} onChange={(e) => setForm((p) => ({ ...p, pass_validity_days: e.target.value }))} />
                </label>
                <label>
                  Driver License Warning (days)
                  <input type="number" value={form.driver_license_warning_days ?? 30} onChange={(e) => setForm((p) => ({ ...p, driver_license_warning_days: e.target.value }))} />
                </label>
                <label>
                  Vehicle Insurance Warning (days)
                  <input type="number" value={form.vehicle_insurance_warning_days ?? 30} onChange={(e) => setForm((p) => ({ ...p, vehicle_insurance_warning_days: e.target.value }))} />
                </label>
                <label>
                  Trip Turnaround Buffer (minutes)
                  <input type="number" value={form.default_trip_buffer_minutes ?? 15} onChange={(e) => setForm((p) => ({ ...p, default_trip_buffer_minutes: e.target.value }))} />
                </label>
                <label>
                  Max Passenger Capacity
                  <input type="number" value={form.max_allowed_passenger_capacity ?? 65} onChange={(e) => setForm((p) => ({ ...p, max_allowed_passenger_capacity: e.target.value }))} />
                </label>
                <label>
                  GPS Stale Threshold (seconds)
                  <input type="number" value={form.gps_stale_threshold_seconds ?? 60} onChange={(e) => setForm((p) => ({ ...p, gps_stale_threshold_seconds: e.target.value }))} />
                </label>
                <label>
                  Attendance Grace Period (minutes)
                  <input type="number" value={form.attendance_grace_minutes ?? 10} onChange={(e) => setForm((p) => ({ ...p, attendance_grace_minutes: e.target.value }))} />
                </label>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={Boolean(form.transport_applications_open)}
                  onChange={(e) => setForm((p) => ({ ...p, transport_applications_open: e.target.checked }))}
                />
                Transport registration applications open
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, color: 'var(--color-danger)' }}>
                <input
                  type="checkbox"
                  checked={Boolean(form.maintenance_mode)}
                  onChange={(e) => setForm((p) => ({ ...p, maintenance_mode: e.target.checked }))}
                />
                Enable Maintenance Mode Banner
              </label>

              <div className="ctms-ops-actions" style={{ justifyContent: 'flex-end' }}>
                <Button type="submit" disabled={saving}>
                  <Save size={16} /> {saving ? 'Saving...' : 'Save Settings'}
                </Button>
              </div>
            </form>
          </Card>
        )}
      </section>
    </DashboardLayout>
  );
}
