import { useEffect, useState } from 'react';
import { ArrowLeft, Save } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../../components/layout/DashboardLayout';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import LoadingSpinner from '../../../components/common/LoadingSpinner';
import ErrorState from '../../../components/common/ErrorState';
import { getTrackingSettings, updateTrackingSettings } from '../../../services/trackingService';
import '../../../components/tracking/tracking.css';

export default function AdminTrackingSettingsPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    getTrackingSettings()
      .then(setForm)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving || !form) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const updated = await updateTrackingSettings({
        update_interval_seconds: Number(form.update_interval_seconds),
        stale_threshold_seconds: Number(form.stale_threshold_seconds),
        retention_days: Number(form.retention_days),
        min_distance_meters: Number(form.min_distance_meters),
        max_accuracy_meters: Number(form.max_accuracy_meters),
        allow_driver_pause: Boolean(form.allow_driver_pause),
        eta_directions_cache_seconds: Number(form.eta_directions_cache_seconds),
      });
      setForm(updated);
      setNotice('Tracking settings saved successfully.');
    } catch (err) {
      setError(err.errors?.length ? err.errors.map((x) => x.message).join(' ') : err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout>
      <section className="ctms-trk-page">
        <div className="ctms-trk-heading">
          <div>
            <button type="button" className="ctms-tp-back" onClick={() => navigate('/admin/live-tracking')}>
              <ArrowLeft size={16} /> Back to Live Map
            </button>
            <h1>GPS Tracking &amp; Retention Settings</h1>
            <p>Configure update intervals, stale thresholds, pause permissions, and history retention.</p>
          </div>
        </div>

        {notice && <div className="ctms-trk-notice-ok" role="status">{notice}</div>}
        {error && <ErrorState message={error} />}

        {loading || !form ? (
          <LoadingSpinner label="Loading tracking settings..." />
        ) : (
          <Card>
            <form className="ctms-trk-form" onSubmit={handleSave} style={{ display: 'grid', gap: '1rem' }}>
              <div className="ctms-trk-form-grid">
                <label>
                  Driver GPS Update Interval (seconds, 3–120)
                  <input
                    type="number"
                    min="3"
                    max="120"
                    value={form.update_interval_seconds}
                    onChange={(e) => setForm((p) => ({ ...p, update_interval_seconds: e.target.value }))}
                  />
                </label>

                <label>
                  Stale Location Threshold (seconds, 15–600)
                  <input
                    type="number"
                    min="15"
                    max="600"
                    value={form.stale_threshold_seconds}
                    onChange={(e) => setForm((p) => ({ ...p, stale_threshold_seconds: e.target.value }))}
                  />
                </label>

                <label>
                  Location History Retention (days, 1–365)
                  <input
                    type="number"
                    min="1"
                    max="365"
                    value={form.retention_days}
                    onChange={(e) => setForm((p) => ({ ...p, retention_days: e.target.value }))}
                  />
                </label>

                <label>
                  Minimum Movement Filter (meters)
                  <input
                    type="number"
                    min="0"
                    max="5000"
                    value={form.min_distance_meters}
                    onChange={(e) => setForm((p) => ({ ...p, min_distance_meters: e.target.value }))}
                  />
                </label>

                <label>
                  Max Acceptable GPS Accuracy (meters)
                  <input
                    type="number"
                    min="5"
                    max="5000"
                    value={form.max_accuracy_meters}
                    onChange={(e) => setForm((p) => ({ ...p, max_accuracy_meters: e.target.value }))}
                  />
                </label>

                <label>
                  Google Directions ETA Cache (seconds, 10–300)
                  <input
                    type="number"
                    min="10"
                    max="300"
                    value={form.eta_directions_cache_seconds}
                    onChange={(e) => setForm((p) => ({ ...p, eta_directions_cache_seconds: e.target.value }))}
                  />
                </label>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontWeight: 600, color: 'var(--color-navy)' }}>
                <input
                  type="checkbox"
                  style={{ width: '18px', height: '18px' }}
                  checked={Boolean(form.allow_driver_pause)}
                  onChange={(e) => setForm((p) => ({ ...p, allow_driver_pause: e.target.checked }))}
                />
                Allow drivers to temporarily pause GPS location sharing during trips
              </label>

              <div className="ctms-trk-actions" style={{ justifyContent: 'flex-end' }}>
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
