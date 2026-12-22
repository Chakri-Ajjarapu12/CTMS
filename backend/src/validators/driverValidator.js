const EMPLOYMENT_STATUSES = ['ACTIVE', 'INACTIVE', 'SUSPENDED', 'ON_LEAVE'];
const LICENSE_STATUSES = ['VALID', 'EXPIRING_SOON', 'EXPIRED', 'PENDING_VERIFICATION', 'VERIFIED'];
const AVAILABILITY_STATUSES = ['AVAILABLE', 'UNAVAILABLE'];

function httpError(statusCode, message, errors = []) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.errors = errors;
  return error;
}

function isValidDate(value) {
  if (!value) return false;
  const trimmed = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const date = new Date(`${trimmed}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === trimmed;
}

function isValidPhone(value) {
  return !value || /^[+]?[\d\s()-]{7,20}$/.test(String(value).trim());
}

function validateDriverPayload(body, { partial = false } = {}) {
  const errors = [];
  const textRequired = (value) => typeof value === 'string' && value.trim().length > 0;

  if (!partial) {
    if (!textRequired(body.full_name)) errors.push({ field: 'full_name', message: 'Full name is required.' });
    if (!textRequired(body.email)) errors.push({ field: 'email', message: 'Email is required.' });
    if (!textRequired(body.employee_id)) errors.push({ field: 'employee_id', message: 'Employee ID is required.' });
    if (!textRequired(body.license_number)) errors.push({ field: 'license_number', message: 'License number is required.' });
    if (!isValidDate(body.license_expiry_date)) errors.push({ field: 'license_expiry_date', message: 'License expiry date is required and must be valid.' });
  }

  if (body.email !== undefined && (!textRequired(body.email) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email))) {
    errors.push({ field: 'email', message: 'Enter a valid email address.' });
  }
  if (body.phone !== undefined && !isValidPhone(body.phone)) errors.push({ field: 'phone', message: 'Enter a valid phone number.' });
  if (body.emergency_contact_phone !== undefined && !isValidPhone(body.emergency_contact_phone)) errors.push({ field: 'emergency_contact_phone', message: 'Enter a valid emergency phone number.' });
  if (body.experience_years !== undefined) {
    const experience = Number(body.experience_years);
    if (!Number.isFinite(experience) || experience < 0) errors.push({ field: 'experience_years', message: 'Experience cannot be negative.' });
  }
  if (body.employment_status !== undefined && !EMPLOYMENT_STATUSES.includes(body.employment_status)) errors.push({ field: 'employment_status', message: 'Select a valid employment status.' });
  if (body.license_verification_status !== undefined && !LICENSE_STATUSES.includes(body.license_verification_status) && body.license_verification_status !== 'VERIFIED') errors.push({ field: 'license_verification_status', message: 'Select a valid license verification status.' });
  if (body.license_expiry_date !== undefined && body.license_expiry_date !== null && body.license_expiry_date !== '' && !isValidDate(body.license_expiry_date)) errors.push({ field: 'license_expiry_date', message: 'Enter a valid license expiry date.' });
  if (body.joining_date !== undefined && body.joining_date !== null && body.joining_date !== '' && !isValidDate(body.joining_date)) errors.push({ field: 'joining_date', message: 'Enter a valid joining date.' });

  if (errors.length) throw httpError(400, 'Please correct the driver information.', errors);
}

function validateAvailabilityPayload(body) {
  const errors = [];
  if (!body.available_from || Number.isNaN(new Date(body.available_from).getTime())) errors.push({ field: 'available_from', message: 'A valid start date and time are required.' });
  if (!body.available_until || Number.isNaN(new Date(body.available_until).getTime())) errors.push({ field: 'available_until', message: 'A valid end date and time are required.' });
  if (body.available_from && body.available_until && new Date(body.available_until) <= new Date(body.available_from)) errors.push({ field: 'available_until', message: 'Available until must be later than available from.' });
  if (body.availability_status !== undefined && !AVAILABILITY_STATUSES.includes(body.availability_status)) errors.push({ field: 'availability_status', message: 'Select AVAILABLE or UNAVAILABLE.' });
  if (errors.length) throw httpError(400, 'Please correct the availability information.', errors);
}

module.exports = {
  EMPLOYMENT_STATUSES,
  LICENSE_STATUSES,
  AVAILABILITY_STATUSES,
  validateDriverPayload,
  validateAvailabilityPayload,
};
