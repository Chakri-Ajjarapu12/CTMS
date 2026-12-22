import { useState } from 'react';
import Button from '../ui/Button';

const EMPTY = {
  registration_number: '', vehicle_name: '', vehicle_type: 'BUS', manufacturer: '',
  model: '', seating_capacity: '', fuel_type: 'DIESEL', status: 'AVAILABLE',
  insurance_expiry_date: '', last_service_date: '', next_service_date: '', description: '',
};

function toDateInput(value) {
  if (!value) return '';
  return String(value).slice(0, 10);
}

function isValidOptionalDate(value) {
  if (value === undefined || value === null || String(value).trim() === '') return true;
  const trimmed = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const date = new Date(`${trimmed}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === trimmed;
}

export default function VehicleForm({ initialValues, onSubmit, submitLabel = 'Save Vehicle', onCancel }) {
  const normalizedInitial = initialValues
    ? {
        ...initialValues,
        insurance_expiry_date: toDateInput(initialValues.insurance_expiry_date),
        last_service_date: toDateInput(initialValues.last_service_date),
        next_service_date: toDateInput(initialValues.next_service_date),
      }
    : {};
  const [values, setValues] = useState({ ...EMPTY, ...normalizedInitial });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const change = (event) => {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  };

  const validate = () => {
    const next = {};
    if (!values.registration_number.trim()) next.registration_number = 'Registration number is required.';
    if (!values.vehicle_name.trim()) next.vehicle_name = 'Vehicle name is required.';
    if (!values.vehicle_type) next.vehicle_type = 'Vehicle type is required.';
    if (!Number.isInteger(Number(values.seating_capacity)) || Number(values.seating_capacity) <= 0) {
      next.seating_capacity = 'Seating capacity must be a positive whole number.';
    }
    for (const field of ['insurance_expiry_date', 'last_service_date', 'next_service_date']) {
      if (!isValidOptionalDate(values[field])) {
        next[field] = 'Enter a valid date.';
      }
    }
    if (
      values.last_service_date &&
      values.next_service_date &&
      isValidOptionalDate(values.last_service_date) &&
      isValidOptionalDate(values.next_service_date) &&
      values.next_service_date < values.last_service_date
    ) {
      next.next_service_date = 'Next service date cannot be earlier than the last service date.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (submitting || !validate()) return;
    setSubmitting(true);
    try {
      await onSubmit({
        ...values,
        seating_capacity: Number(values.seating_capacity),
        insurance_expiry_date: values.insurance_expiry_date?.trim() || null,
        last_service_date: values.last_service_date?.trim() || null,
        next_service_date: values.next_service_date?.trim() || null,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const fieldError = (name) => errors[name] ? <span className="ctms-form-error">{errors[name]}</span> : null;

  return (
    <form className="ctms-vehicle-form" onSubmit={submit}>
      <h2>Basic Information</h2>
      <div className="ctms-form-grid">
        <label>Registration Number *<input name="registration_number" value={values.registration_number} onChange={change} />{fieldError('registration_number')}</label>
        <label>Vehicle Name *<input name="vehicle_name" value={values.vehicle_name} onChange={change} />{fieldError('vehicle_name')}</label>
        <label>Vehicle Type *<select name="vehicle_type" value={values.vehicle_type} onChange={change}><option>BUS</option><option>MINI_BUS</option><option>CAR</option><option>VAN</option><option>OTHER</option></select>{fieldError('vehicle_type')}</label>
        <label>Manufacturer<input name="manufacturer" value={values.manufacturer || ''} onChange={change} /></label>
        <label>Model<input name="model" value={values.model || ''} onChange={change} /></label>
        <label>Seating Capacity *<input name="seating_capacity" type="number" min="1" value={values.seating_capacity} onChange={change} />{fieldError('seating_capacity')}</label>
      </div>
      <h2>Technical Information</h2>
      <div className="ctms-form-grid">
        <label>Fuel Type<select name="fuel_type" value={values.fuel_type || 'DIESEL'} onChange={change}><option>DIESEL</option><option>PETROL</option><option>CNG</option><option>ELECTRIC</option><option>HYBRID</option><option>OTHER</option></select></label>
        <label>Vehicle Status<select name="status" value={values.status} onChange={change}><option>AVAILABLE</option><option>ON_TRIP</option><option>MAINTENANCE</option><option>INACTIVE</option></select></label>
      </div>
      <h2>Document Information</h2>
      <div className="ctms-form-grid">
        <label>Insurance Expiry Date<input name="insurance_expiry_date" type="date" value={values.insurance_expiry_date || ''} onChange={change} />{fieldError('insurance_expiry_date')}</label>
        <label>Last Service Date<input name="last_service_date" type="date" value={values.last_service_date || ''} onChange={change} />{fieldError('last_service_date')}</label>
        <label>Next Service Date<input name="next_service_date" type="date" value={values.next_service_date || ''} onChange={change} />{fieldError('next_service_date')}</label>
      </div>
      <label>Additional Information<textarea name="description" rows="4" value={values.description || ''} onChange={change} /></label>
      <div className="ctms-form-actions">
        {onCancel && <Button variant="outline" type="button" onClick={onCancel}>Cancel</Button>}
        <Button type="submit" disabled={submitting}>{submitting ? 'Saving...' : submitLabel}</Button>
      </div>
    </form>
  );
}
