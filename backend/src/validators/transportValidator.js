const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const PHONE_REGEX = /^\+?[0-9\s\-()]{10,18}$/;

function httpError(statusCode, message, errors = []) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.errors = errors;
  return err;
}

function isUuid(val) {
  return UUID_REGEX.test(String(val || '').trim());
}

function assertUuid(val, label = 'ID') {
  if (!isUuid(val)) {
    throw httpError(400, `Invalid ${label}.`);
  }
}

function assertOptionalUuid(val, label = 'ID') {
  if (val !== undefined && val !== null && String(val).trim() !== '' && !isUuid(val)) {
    throw httpError(400, `Invalid ${label}.`);
  }
}

function isValidDate(value) {
  if (!DATE_REGEX.test(String(value || '').trim())) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === String(value).trim();
}

function validateApplicationPayload(body, { partial = false, requireConfirm = false } = {}) {
  const errors = [];

  if (!partial) {
    if (!body.academic_period || !String(body.academic_period).trim()) {
      errors.push({ field: 'academic_period', message: 'Academic year or transport period is required.' });
    }
    if (!isUuid(body.route_id)) {
      errors.push({ field: 'route_id', message: 'Please select a valid route.' });
    }
    if (!isUuid(body.boarding_stop_id)) {
      errors.push({ field: 'boarding_stop_id', message: 'Please select a valid boarding stop.' });
    }
    if (!isUuid(body.schedule_id)) {
      errors.push({ field: 'schedule_id', message: 'Please select a valid schedule.' });
    }
    if (!isValidDate(body.transport_start_date)) {
      errors.push({ field: 'transport_start_date', message: 'Valid transport start date is required.' });
    }
    if (!isValidDate(body.transport_end_date)) {
      errors.push({ field: 'transport_end_date', message: 'Valid transport end date is required.' });
    }
    if (!body.emergency_contact_name || !String(body.emergency_contact_name).trim()) {
      errors.push({ field: 'emergency_contact_name', message: 'Emergency contact name is required.' });
    }
    if (!body.emergency_contact_relationship || !String(body.emergency_contact_relationship).trim()) {
      errors.push({ field: 'emergency_contact_relationship', message: 'Emergency contact relationship is required.' });
    }
    if (!PHONE_REGEX.test(String(body.emergency_contact_phone || '').trim())) {
      errors.push({ field: 'emergency_contact_phone', message: 'Valid emergency contact phone number is required.' });
    }
  } else {
    if (body.academic_period !== undefined && !String(body.academic_period).trim()) {
      errors.push({ field: 'academic_period', message: 'Academic period cannot be empty.' });
    }
    if (body.route_id !== undefined && !isUuid(body.route_id)) {
      errors.push({ field: 'route_id', message: 'Select a valid route.' });
    }
    if (body.boarding_stop_id !== undefined && !isUuid(body.boarding_stop_id)) {
      errors.push({ field: 'boarding_stop_id', message: 'Select a valid boarding stop.' });
    }
    if (body.schedule_id !== undefined && !isUuid(body.schedule_id)) {
      errors.push({ field: 'schedule_id', message: 'Select a valid schedule.' });
    }
    if (body.transport_start_date !== undefined && !isValidDate(body.transport_start_date)) {
      errors.push({ field: 'transport_start_date', message: 'Enter a valid transport start date.' });
    }
    if (body.transport_end_date !== undefined && !isValidDate(body.transport_end_date)) {
      errors.push({ field: 'transport_end_date', message: 'Enter a valid transport end date.' });
    }
    if (body.emergency_contact_name !== undefined && !String(body.emergency_contact_name).trim()) {
      errors.push({ field: 'emergency_contact_name', message: 'Emergency contact name cannot be empty.' });
    }
    if (body.emergency_contact_relationship !== undefined && !String(body.emergency_contact_relationship).trim()) {
      errors.push({ field: 'emergency_contact_relationship', message: 'Emergency contact relationship cannot be empty.' });
    }
    if (
      body.emergency_contact_phone !== undefined &&
      !PHONE_REGEX.test(String(body.emergency_contact_phone || '').trim())
    ) {
      errors.push({ field: 'emergency_contact_phone', message: 'Enter a valid emergency contact phone number.' });
    }
  }

  if (body.dropoff_stop_id !== undefined && body.dropoff_stop_id !== null && body.dropoff_stop_id !== '') {
    if (!isUuid(body.dropoff_stop_id)) {
      errors.push({ field: 'dropoff_stop_id', message: 'Select a valid drop-off stop.' });
    } else if (body.boarding_stop_id && body.dropoff_stop_id === body.boarding_stop_id) {
      errors.push({ field: 'dropoff_stop_id', message: 'Drop-off stop cannot be the same as the boarding stop.' });
    }
  }

  if (
    body.transport_start_date &&
    body.transport_end_date &&
    isValidDate(body.transport_start_date) &&
    isValidDate(body.transport_end_date) &&
    body.transport_end_date < body.transport_start_date
  ) {
    errors.push({ field: 'transport_end_date', message: 'Transport end date cannot be earlier than start date.' });
  }

  if (requireConfirm && body.confirmed_accuracy !== true) {
    errors.push({ field: 'confirmed_accuracy', message: 'Please confirm that all application information is accurate.' });
  }

  if (errors.length) {
    throw httpError(400, 'Please review and correct the highlighted application fields.', errors);
  }
}

function validateChangeRequestPayload(body) {
  const errors = [];
  if (!isUuid(body.passenger_allocation_id)) {
    errors.push({ field: 'passenger_allocation_id', message: 'A valid active passenger allocation is required.' });
  }
  if (!isUuid(body.requested_route_id)) {
    errors.push({ field: 'requested_route_id', message: 'Select a valid requested route.' });
  }
  if (!isUuid(body.requested_boarding_stop_id)) {
    errors.push({ field: 'requested_boarding_stop_id', message: 'Select a valid requested boarding stop.' });
  }
  if (
    body.requested_dropoff_stop_id !== undefined &&
    body.requested_dropoff_stop_id !== null &&
    body.requested_dropoff_stop_id !== ''
  ) {
    if (!isUuid(body.requested_dropoff_stop_id)) {
      errors.push({ field: 'requested_dropoff_stop_id', message: 'Select a valid requested drop-off stop.' });
    } else if (body.requested_dropoff_stop_id === body.requested_boarding_stop_id) {
      errors.push({ field: 'requested_dropoff_stop_id', message: 'Drop-off stop cannot match boarding stop.' });
    }
  }
  if (!isUuid(body.requested_schedule_id)) {
    errors.push({ field: 'requested_schedule_id', message: 'Select a valid requested schedule.' });
  }
  if (body.requested_start_date && !isValidDate(body.requested_start_date)) {
    errors.push({ field: 'requested_start_date', message: 'Enter a valid start date.' });
  }
  if (body.requested_end_date && !isValidDate(body.requested_end_date)) {
    errors.push({ field: 'requested_end_date', message: 'Enter a valid end date.' });
  }
  if (
    body.requested_start_date &&
    body.requested_end_date &&
    body.requested_end_date < body.requested_start_date
  ) {
    errors.push({ field: 'requested_end_date', message: 'End date cannot be earlier than start date.' });
  }
  if (!body.reason || String(body.reason).trim().length < 5) {
    errors.push({ field: 'reason', message: 'Please provide a reason (at least 5 characters).' });
  }

  if (errors.length) {
    throw httpError(400, 'Please correct the change request details.', errors);
  }
}

module.exports = {
  isUuid,
  assertUuid,
  assertOptionalUuid,
  isValidDate,
  validateApplicationPayload,
  validateChangeRequestPayload,
};
