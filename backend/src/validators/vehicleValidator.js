const VEHICLE_TYPES = ['BUS', 'MINI_BUS', 'CAR', 'VAN', 'OTHER'];
const FUEL_TYPES = ['DIESEL', 'PETROL', 'CNG', 'ELECTRIC', 'HYBRID', 'OTHER'];
const VEHICLE_STATUSES = ['AVAILABLE', 'ON_TRIP', 'MAINTENANCE', 'INACTIVE'];
const MAINTENANCE_TYPES = ['SERVICE', 'REPAIR', 'INSPECTION'];

function httpError(statusCode, message, errors = []) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.errors = errors;
  return error;
}

function isValidDate(value) {
  if (value === undefined || value === null || value === '') return true;
  const trimmed = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const date = new Date(`${trimmed}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === trimmed;
}

function validateVehiclePayload(body, { partial = false } = {}) {
  const errors = [];
  const required = (value) => typeof value === 'string' ? value.trim().length > 0 : value !== undefined && value !== null;

  if (!partial && !required(body.registration_number)) errors.push({ field: 'registration_number', message: 'Registration number is required.' });
  if (!partial && !required(body.vehicle_name)) errors.push({ field: 'vehicle_name', message: 'Vehicle name is required.' });
  if (!partial && !required(body.vehicle_type)) errors.push({ field: 'vehicle_type', message: 'Vehicle type is required.' });

  if (body.registration_number !== undefined && !required(body.registration_number)) errors.push({ field: 'registration_number', message: 'Registration number cannot be blank.' });
  if (body.vehicle_name !== undefined && !required(body.vehicle_name)) errors.push({ field: 'vehicle_name', message: 'Vehicle name cannot be blank.' });
  if (body.vehicle_type !== undefined && !VEHICLE_TYPES.includes(body.vehicle_type)) errors.push({ field: 'vehicle_type', message: 'Select a valid vehicle type.' });
  if (body.fuel_type !== undefined && body.fuel_type !== null && !FUEL_TYPES.includes(body.fuel_type)) errors.push({ field: 'fuel_type', message: 'Select a valid fuel type.' });
  if (body.status !== undefined && !VEHICLE_STATUSES.includes(body.status)) errors.push({ field: 'status', message: 'Select a valid vehicle status.' });

  if (body.seating_capacity !== undefined) {
    const capacity = Number(body.seating_capacity);
    if (!Number.isInteger(capacity) || capacity <= 0) errors.push({ field: 'seating_capacity', message: 'Seating capacity must be a positive whole number.' });
  } else if (!partial) {
    errors.push({ field: 'seating_capacity', message: 'Seating capacity is required.' });
  }

  for (const field of ['insurance_expiry_date', 'last_service_date', 'next_service_date']) {
    if (body[field] !== undefined && body[field] !== null && body[field] !== '' && !isValidDate(body[field])) {
      errors.push({ field, message: 'Enter a valid date.' });
    }
  }
  if (body.last_service_date && body.next_service_date && body.next_service_date < body.last_service_date) {
    errors.push({ field: 'next_service_date', message: 'Next service date cannot be earlier than the last service date.' });
  }

  if (errors.length) throw httpError(400, 'Please correct the vehicle information.', errors);
}

function validateMaintenancePayload(body, { partial = false } = {}) {
  const errors = [];
  if (!partial && !MAINTENANCE_TYPES.includes(body.maintenance_type)) errors.push({ field: 'maintenance_type', message: 'Select SERVICE, REPAIR, or INSPECTION.' });
  if (body.maintenance_type !== undefined && !MAINTENANCE_TYPES.includes(body.maintenance_type)) errors.push({ field: 'maintenance_type', message: 'Select SERVICE, REPAIR, or INSPECTION.' });
  if (!partial && !isValidDate(body.service_date)) errors.push({ field: 'service_date', message: 'Service date is required and must be valid.' });
  if (body.service_date !== undefined && body.service_date !== null && !isValidDate(body.service_date)) errors.push({ field: 'service_date', message: 'Enter a valid service date.' });
  if (body.next_service_date !== undefined && body.next_service_date !== null && !isValidDate(body.next_service_date)) errors.push({ field: 'next_service_date', message: 'Enter a valid next service date.' });
  if (body.service_date && body.next_service_date && body.next_service_date < body.service_date) errors.push({ field: 'next_service_date', message: 'Next service date cannot be earlier than the service date.' });
  if (body.cost !== undefined) {
    const cost = Number(body.cost);
    if (!Number.isFinite(cost) || cost < 0) errors.push({ field: 'cost', message: 'Maintenance cost must be a non-negative number.' });
  }
  if (!partial && (body.service_date === undefined || body.service_date === null || body.service_date === '')) errors.push({ field: 'service_date', message: 'Service date is required.' });
  if (errors.length) throw httpError(400, 'Please correct the maintenance record.', errors);
}

module.exports = {
  VEHICLE_TYPES,
  FUEL_TYPES,
  VEHICLE_STATUSES,
  MAINTENANCE_TYPES,
  validateVehiclePayload,
  validateMaintenancePayload,
};
