import { useState } from 'react';
import Button from '../ui/Button';

export default function MaintenanceForm({ initialValues, onSubmit, onCancel, submitLabel = 'Save Record' }) {
  const [values, setValues] = useState(initialValues || { maintenance_type: 'SERVICE', description: '', service_date: '', next_service_date: '', cost: '', service_provider: '', remarks: '' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const change = (event) => setValues((current) => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    if (!values.service_date) { setError('Service date is required.'); return; }
    if (values.next_service_date && values.next_service_date < values.service_date) { setError('Next service date cannot be earlier than the service date.'); return; }
    setError('');
    setSubmitting(true);
    try { await onSubmit({ ...values, cost: Number(values.cost || 0) }); } finally { setSubmitting(false); }
  };
  return (
    <form className="ctms-vehicle-form" onSubmit={submit}>
      {error && <div className="ctms-form-error" role="alert">{error}</div>}
      <div className="ctms-form-grid">
        <label>Maintenance Type<select name="maintenance_type" value={values.maintenance_type} onChange={change}><option>SERVICE</option><option>REPAIR</option><option>INSPECTION</option></select></label>
        <label>Service Date *<input name="service_date" type="date" value={values.service_date || ''} onChange={change} /></label>
        <label>Next Service Date<input name="next_service_date" type="date" value={values.next_service_date || ''} onChange={change} /></label>
        <label>Cost<input name="cost" type="number" min="0" step="0.01" value={values.cost} onChange={change} /></label>
        <label>Service Provider<input name="service_provider" value={values.service_provider || ''} onChange={change} /></label>
      </div>
      <label>Description<textarea name="description" rows="3" value={values.description || ''} onChange={change} /></label>
      <label>Remarks<textarea name="remarks" rows="3" value={values.remarks || ''} onChange={change} /></label>
      <div className="ctms-form-actions">{onCancel && <Button variant="outline" type="button" onClick={onCancel}>Cancel</Button>}<Button type="submit" disabled={submitting}>{submitting ? 'Saving...' : submitLabel}</Button></div>
    </form>
  );
}
