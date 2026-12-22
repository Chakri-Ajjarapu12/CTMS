import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, MapPin, PhoneCall, Route, User } from 'lucide-react';
import Button from '../ui/Button';
import LoadingSpinner from '../common/LoadingSpinner';
import ErrorState from '../common/ErrorState';
import { useAuth } from '../../hooks/useAuth';
import { getTransportOptions } from '../../services/transportService';
import './transport.css';

function toLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function deriveScheduleDates(schedule) {
  const today = toLocalDateStr(new Date());
  const defaultEnd = toLocalDateStr(new Date(Date.now() + 180 * 86400000));
  if (!schedule) {
    return { start: today, end: defaultEnd };
  }
  const schedFrom = schedule.effective_from ? String(schedule.effective_from).slice(0, 10) : today;
  const schedUntil = schedule.effective_until
    ? String(schedule.effective_until).slice(0, 10)
    : toLocalDateStr(new Date(Math.max(Date.now(), new Date(`${schedFrom}T00:00:00`).getTime()) + 180 * 86400000));

  const start = today >= schedFrom && today <= schedUntil ? today : schedFrom;
  const end = schedUntil >= start ? schedUntil : start;
  return { start, end };
}

export default function TransportApplicationForm({
  role = null,
  initialValues = null,
  isRenewal = false,
  onSaveDraft,
  onSubmitApplication,
  onCancel,
}) {
  const { user } = useAuth();
  const isStudent = (role || user?.role) === 'STUDENT';
  const profile = user?.profile || {};

  const [options, setOptions] = useState({ routes: [], schedules: [] });
  const [loadingOpts, setLoadingOpts] = useState(true);
  const [optsError, setOptsError] = useState('');

  const [values, setValues] = useState({
    academic_period: initialValues?.academic_period || profile.academic_year || '2026-27',
    route_id: initialValues?.route_id || '',
    boarding_stop_id: initialValues?.boarding_stop_id || '',
    dropoff_stop_id: initialValues?.dropoff_stop_id || '',
    schedule_id: initialValues?.schedule_id || '',
    transport_start_date: initialValues?.transport_start_date || '',
    transport_end_date: initialValues?.transport_end_date || '',
    special_requirements: initialValues?.special_requirements || '',
    additional_notes: initialValues?.additional_notes || '',
    supporting_document_name: initialValues?.supporting_document_name || '',
    supporting_document_url: initialValues?.supporting_document_url || '',
    emergency_contact_name: initialValues?.emergency_contact_name || '',
    emergency_contact_relationship: initialValues?.emergency_contact_relationship || '',
    emergency_contact_phone: initialValues?.emergency_contact_phone || '',
    phone_fallback: user?.phone || '',
    confirmed_accuracy: false,
  });

  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingOpts(true);
    getTransportOptions()
      .then((data) => {
        if (active) setOptions(data || { routes: [], schedules: [] });
      })
      .catch((err) => {
        if (active) setOptsError(err.message);
      })
      .finally(() => {
        if (active) setLoadingOpts(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedRoute = useMemo(
    () => options.routes.find((r) => r.id === values.route_id) || null,
    [options.routes, values.route_id]
  );

  const routeStops = useMemo(() => selectedRoute?.stops || [], [selectedRoute]);
  const boardingStops = useMemo(
    () => routeStops.filter((s) => s.pickup_enabled !== false),
    [routeStops]
  );
  const dropoffStops = useMemo(
    () => routeStops.filter((s) => s.dropoff_enabled !== false && s.stop_id !== values.boarding_stop_id),
    [routeStops, values.boarding_stop_id]
  );

  const routeSchedules = useMemo(
    () => options.schedules.filter((s) => s.route_id === values.route_id),
    [options.schedules, values.route_id]
  );

  const autoMatchedSchedule = useMemo(
    () => routeSchedules.find((s) => Number(s.available_seats || 0) > 0) || routeSchedules[0] || null,
    [routeSchedules]
  );

  const selectedSchedule = useMemo(() => {
    if (values.schedule_id) {
      return routeSchedules.find((s) => s.id === values.schedule_id) || autoMatchedSchedule;
    }
    return isStudent ? autoMatchedSchedule : null;
  }, [routeSchedules, values.schedule_id, isStudent, autoMatchedSchedule]);

  const selectedBoardingStop = useMemo(
    () => routeStops.find((s) => s.stop_id === values.boarding_stop_id) || null,
    [routeStops, values.boarding_stop_id]
  );

  const selectedDropoffStop = useMemo(
    () => routeStops.find((s) => s.stop_id === values.dropoff_stop_id) || null,
    [routeStops, values.dropoff_stop_id]
  );

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setValues((prev) => {
      const next = { ...prev, [name]: type === 'checkbox' ? checked : value };
      if (name === 'route_id') {
        next.boarding_stop_id = '';
        next.dropoff_stop_id = '';
        if (isStudent) {
          const matchedForRoute = options.schedules.filter((s) => s.route_id === value);
          const best = matchedForRoute.find((s) => Number(s.available_seats || 0) > 0) || matchedForRoute[0] || null;
          next.schedule_id = best ? best.id : '';
          const dates = deriveScheduleDates(best);
          next.transport_start_date = dates.start;
          next.transport_end_date = dates.end;
        } else {
          next.schedule_id = '';
        }
      }
      if (name === 'boarding_stop_id' && next.dropoff_stop_id === value) {
        next.dropoff_stop_id = '';
      }
      if (name === 'schedule_id') {
        const sch = options.schedules.find((s) => s.id === value);
        if (sch) {
          if (!prev.transport_start_date && sch.effective_from) {
            next.transport_start_date = sch.effective_from;
          }
          if (!prev.transport_end_date && sch.effective_until) {
            next.transport_end_date = sch.effective_until;
          }
        }
      }
      return next;
    });
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  const validateStudent = () => {
    const next = {};
    const effectivePhone = (user?.phone || values.phone_fallback || '').trim();
    if (!/^\+?[0-9\s\-()]{10,18}$/.test(effectivePhone)) {
      next.phone_fallback = 'A valid 10–15 digit phone number is required.';
    }
    if (!values.route_id) {
      next.route_id = 'Please select your preferred route.';
    } else if (!selectedSchedule) {
      next.route_id = 'No published schedule is currently available for this route.';
    }
    if (!values.boarding_stop_id) {
      next.boarding_stop_id = 'Please select your boarding point / bus stop.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const validate = (requireConfirm) => {
    if (isStudent) {
      return validateStudent();
    }

    const next = {};
    if (!values.academic_period?.trim()) next.academic_period = 'Academic year or period is required.';
    if (!values.route_id) next.route_id = 'Please select an active route.';
    if (!values.boarding_stop_id) next.boarding_stop_id = 'Please select a boarding stop.';
    if (!values.schedule_id) next.schedule_id = 'Please select a published schedule.';
    if (!values.transport_start_date) next.transport_start_date = 'Start date is required.';
    if (!values.transport_end_date) next.transport_end_date = 'End date is required.';
    if (
      values.transport_start_date &&
      values.transport_end_date &&
      values.transport_end_date < values.transport_start_date
    ) {
      next.transport_end_date = 'End date cannot be earlier than start date.';
    }
    if (!values.emergency_contact_name?.trim()) {
      next.emergency_contact_name = 'Emergency contact name is required.';
    }
    if (!values.emergency_contact_relationship?.trim()) {
      next.emergency_contact_relationship = 'Relationship is required.';
    }
    if (!/^\+?[0-9\s\-()]{10,18}$/.test(String(values.emergency_contact_phone || '').trim())) {
      next.emergency_contact_phone = 'Enter a valid 10–15 digit phone number.';
    }
    if (requireConfirm && !values.confirmed_accuracy) {
      next.confirmed_accuracy = 'Please confirm that all details above are accurate.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleAction = async (submitNow) => {
    if (submitting) return;
    if (!validate(submitNow)) return;
    setSubmitting(true);
    try {
      let payload;
      if (isStudent) {
        const activeSchedule = selectedSchedule;
        const derivedDates = deriveScheduleDates(activeSchedule);
        const startDate = initialValues?.transport_start_date || values.transport_start_date || derivedDates.start;
        const endDate = initialValues?.transport_end_date || values.transport_end_date || derivedDates.end;
        const contactPhone = (user?.phone || values.phone_fallback || '').trim();

        payload = {
          academic_period: (profile.academic_year || values.academic_period || '2026-27').trim(),
          route_id: values.route_id,
          boarding_stop_id: values.boarding_stop_id,
          dropoff_stop_id: initialValues?.dropoff_stop_id || null,
          schedule_id: activeSchedule?.id || values.schedule_id,
          transport_start_date: startDate,
          transport_end_date: endDate,
          emergency_contact_name: (initialValues?.emergency_contact_name || user?.full_name || 'Student Contact').trim(),
          emergency_contact_relationship: (initialValues?.emergency_contact_relationship || 'Self').trim(),
          emergency_contact_phone: (initialValues?.emergency_contact_phone || contactPhone).trim(),
          confirmed_accuracy: Boolean(submitNow),
          submit: submitNow,
        };
      } else {
        payload = {
          ...values,
          dropoff_stop_id: values.dropoff_stop_id || null,
          submit: submitNow,
        };
      }

      if (submitNow) {
        await onSubmitApplication(payload);
      } else if (onSaveDraft) {
        await onSaveDraft(payload);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingOpts) return <LoadingSpinner label="Loading eligible routes and schedules..." />;
  if (optsError) return <ErrorState message={optsError} />;

  const errEl = (field) =>
    errors[field] ? <span className="ctms-tp-error">{errors[field]}</span> : null;

  if (isStudent) {
    return (
      <form
        className="ctms-tp-form"
        onSubmit={(e) => {
          e.preventDefault();
          handleAction(true);
        }}
        noValidate
      >
        <section className="ctms-tp-section">
          <h2>
            <User size={18} aria-hidden="true" />
            Student Profile Details
          </h2>
          <div className="ctms-tp-grid">
            <div className="ctms-tp-field">
              <span>Student Name</span>
              <div className="ctms-tp-readonly">{user?.full_name || '—'}</div>
            </div>
            <div className="ctms-tp-field">
              <span>Roll Number / Student ID</span>
              <div className="ctms-tp-readonly">{profile.student_registration_number || '—'}</div>
            </div>
            <div className="ctms-tp-field">
              <span>Department</span>
              <div className="ctms-tp-readonly">{profile.department || '—'}</div>
            </div>
            <div className="ctms-tp-field">
              <span>Year of Study</span>
              <div className="ctms-tp-readonly">{profile.academic_year || '—'}</div>
            </div>
            {user?.phone ? (
              <div className="ctms-tp-field">
                <span>Phone Number</span>
                <div className="ctms-tp-readonly">{user.phone}</div>
              </div>
            ) : (
              <label>
                Phone Number *
                <input
                  type="tel"
                  name="phone_fallback"
                  value={values.phone_fallback}
                  onChange={handleChange}
                  placeholder="+91 9876543210"
                />
                {errEl('phone_fallback')}
              </label>
            )}
          </div>
        </section>

        <section className="ctms-tp-section">
          <h2>
            <Route size={18} aria-hidden="true" />
            Route &amp; Boarding Point
          </h2>
          <div className="ctms-tp-grid">
            <label>
              Preferred Route *
              <select name="route_id" value={values.route_id} onChange={handleChange}>
                <option value="">Choose an active route</option>
                {options.routes.map((route) => (
                  <option key={route.id} value={route.id}>
                    {route.route_code} — {route.route_name} ({route.starting_point} to {route.destination})
                  </option>
                ))}
              </select>
              {errEl('route_id')}
            </label>

            <label>
              Boarding Point / Bus Stop *
              <select
                name="boarding_stop_id"
                value={values.boarding_stop_id}
                onChange={handleChange}
                disabled={!values.route_id}
              >
                <option value="">
                  {values.route_id ? 'Select your boarding stop' : 'Select a preferred route first'}
                </option>
                {boardingStops.map((stop) => (
                  <option key={stop.stop_id} value={stop.stop_id}>
                    #{stop.stop_sequence} {stop.stop_name}
                    {stop.estimated_arrival_offset_minutes
                      ? ` (+${stop.estimated_arrival_offset_minutes} min)`
                      : ''}
                  </option>
                ))}
              </select>
              {errEl('boarding_stop_id')}
            </label>
          </div>

          {selectedRoute && (
            <div style={{ marginTop: '0.9rem' }}>
              {selectedSchedule && (
                <p style={{ fontSize: '0.84rem', color: 'var(--color-text-muted)', marginBottom: '0.6rem' }}>
                  <strong>Assigned Schedule:</strong> {selectedSchedule.schedule_code} ({selectedSchedule.departure_time} &rarr; {selectedSchedule.estimated_arrival_time}) &middot;{' '}
                  <strong>{selectedSchedule.available_seats}</strong> of {selectedSchedule.permitted_capacity} seats open
                </p>
              )}
              <strong style={{ fontSize: '0.85rem', color: 'var(--color-navy)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <MapPin size={15} aria-hidden="true" />
                Route Stops ({selectedRoute.starting_point} &rarr; {selectedRoute.destination})
              </strong>
              <div className="ctms-tp-stop-seq">
                {routeStops.length ? (
                  routeStops.map((stop) => (
                    <div className="ctms-tp-stop-chip" key={stop.stop_id}>
                      <span>{stop.stop_sequence}</span>
                      {stop.stop_name}
                    </div>
                  ))
                ) : (
                  <small style={{ color: 'var(--color-text-muted)' }}>No stops configured on this route.</small>
                )}
              </div>
            </div>
          )}
        </section>

        <div className="ctms-tp-actions" style={{ justifyContent: 'flex-end' }}>
          {onCancel && (
            <Button type="button" variant="outline" onClick={onCancel} disabled={submitting}>
              Cancel
            </Button>
          )}
          {!isRenewal && onSaveDraft && (
            <Button
              type="button"
              variant="outline"
              onClick={() => handleAction(false)}
              disabled={submitting}
            >
              Save as Draft
            </Button>
          )}
          <Button type="submit" disabled={submitting}>
            {submitting
              ? 'Submitting...'
              : isRenewal
                ? 'Submit Renewal Application'
                : 'Submit Application'}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <form
      className="ctms-tp-form"
      onSubmit={(e) => {
        e.preventDefault();
        handleAction(true);
      }}
      noValidate
    >
      {/* Section A: Applicant Details */}
      <section className="ctms-tp-section">
        <h2>
          <User size={18} aria-hidden="true" />
          Section A: Applicant Details
        </h2>
        <div className="ctms-tp-grid">
          <div className="ctms-tp-field">
            <span>Full Name</span>
            <div className="ctms-tp-readonly">{user?.full_name || '—'}</div>
          </div>
          <div className="ctms-tp-field">
            <span>Employee ID</span>
            <div className="ctms-tp-readonly">{profile.employee_id || '—'}</div>
          </div>
          <div className="ctms-tp-field">
            <span>Email Address</span>
            <div className="ctms-tp-readonly">{user?.email || '—'}</div>
          </div>
          <div className="ctms-tp-field">
            <span>Phone Number</span>
            <div className="ctms-tp-readonly">{user?.phone || 'Not provided'}</div>
          </div>
          <div className="ctms-tp-field">
            <span>Department</span>
            <div className="ctms-tp-readonly">{profile.department || '—'}</div>
          </div>
          <div className="ctms-tp-field">
            <span>Designation</span>
            <div className="ctms-tp-readonly">{profile.designation || '—'}</div>
          </div>
        </div>
      </section>

      {/* Section B: Transportation Details */}
      <section className="ctms-tp-section">
        <h2>
          <Route size={18} aria-hidden="true" />
          Section B: Transportation Details
        </h2>
        <div className="ctms-tp-grid">
          <label>
            Academic Year / Transport Period *
            <input
              name="academic_period"
              value={values.academic_period}
              onChange={handleChange}
              placeholder="e.g., 2026-27 or 2026-27 Sem 1"
            />
            {errEl('academic_period')}
          </label>

          <label>
            Select Route *
            <select name="route_id" value={values.route_id} onChange={handleChange}>
              <option value="">Choose an active route</option>
              {options.routes.map((route) => (
                <option key={route.id} value={route.id}>
                  {route.route_code} — {route.route_name} ({route.starting_point} to {route.destination})
                </option>
              ))}
            </select>
            {errEl('route_id')}
          </label>

          <label>
            Boarding Stop *
            <select
              name="boarding_stop_id"
              value={values.boarding_stop_id}
              onChange={handleChange}
              disabled={!values.route_id}
            >
              <option value="">
                {values.route_id ? 'Select boarding stop' : 'Select a route first'}
              </option>
              {boardingStops.map((stop) => (
                <option key={stop.stop_id} value={stop.stop_id}>
                  #{stop.stop_sequence} {stop.stop_name}
                  {stop.estimated_arrival_offset_minutes
                    ? ` (+${stop.estimated_arrival_offset_minutes} min)`
                    : ''}
                </option>
              ))}
            </select>
            {errEl('boarding_stop_id')}
          </label>

          <label>
            Drop-off Stop (Optional)
            <select
              name="dropoff_stop_id"
              value={values.dropoff_stop_id}
              onChange={handleChange}
              disabled={!values.route_id}
            >
              <option value="">Default Campus / Route Destination</option>
              {dropoffStops.map((stop) => (
                <option key={stop.stop_id} value={stop.stop_id}>
                  #{stop.stop_sequence} {stop.stop_name}
                </option>
              ))}
            </select>
            {errEl('dropoff_stop_id')}
          </label>

          <label>
            Preferred Schedule *
            <select
              name="schedule_id"
              value={values.schedule_id}
              onChange={handleChange}
              disabled={!values.route_id}
            >
              <option value="">
                {values.route_id
                  ? routeSchedules.length
                    ? 'Select published schedule'
                    : 'No published schedules for this route'
                  : 'Select a route first'}
              </option>
              {routeSchedules.map((sch) => (
                <option key={sch.id} value={sch.id}>
                  {sch.schedule_code} — {sch.schedule_name} ({sch.departure_time} | {sch.available_seats}/{sch.permitted_capacity} seats left)
                </option>
              ))}
            </select>
            {errEl('schedule_id')}
          </label>

          <div className="ctms-tp-field">
            <span>Schedule Timing &amp; Capacity</span>
            <div className="ctms-tp-readonly">
              {selectedSchedule
                ? `${selectedSchedule.departure_time} → ${selectedSchedule.estimated_arrival_time} · ${selectedSchedule.available_seats} of ${selectedSchedule.permitted_capacity} seats open`
                : 'Select a schedule to inspect capacity'}
            </div>
          </div>

          <label>
            Transport Start Date *
            <input
              type="date"
              name="transport_start_date"
              value={values.transport_start_date}
              onChange={handleChange}
            />
            {errEl('transport_start_date')}
          </label>

          <label>
            Transport End Date *
            <input
              type="date"
              name="transport_end_date"
              value={values.transport_end_date}
              onChange={handleChange}
            />
            {errEl('transport_end_date')}
          </label>

          <label>
            Special Transportation Requirements
            <input
              name="special_requirements"
              value={values.special_requirements}
              onChange={handleChange}
              placeholder="e.g., Accessibility seating or medical need"
            />
          </label>

          <label>
            Supporting Document Reference (Optional)
            <input
              name="supporting_document_url"
              value={values.supporting_document_url}
              onChange={handleChange}
              placeholder="Optional document link or ID reference"
            />
          </label>
        </div>

        <label className="ctms-tp-field" style={{ marginTop: '0.85rem' }}>
          <span>Additional Notes</span>
          <textarea
            name="additional_notes"
            rows="2"
            value={values.additional_notes}
            onChange={handleChange}
            placeholder="Any additional information for the transport office"
          />
        </label>

        {selectedRoute && (
          <div style={{ marginTop: '0.9rem' }}>
            <strong style={{ fontSize: '0.85rem', color: 'var(--color-navy)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <MapPin size={15} aria-hidden="true" />
              Route Stop Sequence ({selectedRoute.starting_point} → {selectedRoute.destination}
              {selectedRoute.distance_km ? ` · ${selectedRoute.distance_km} km` : ''}
              {selectedRoute.estimated_duration_minutes ? ` · ${selectedRoute.estimated_duration_minutes} mins` : ''})
            </strong>
            <div className="ctms-tp-stop-seq">
              {routeStops.length ? (
                routeStops.map((stop) => (
                  <div className="ctms-tp-stop-chip" key={stop.stop_id}>
                    <span>{stop.stop_sequence}</span>
                    {stop.stop_name}
                  </div>
                ))
              ) : (
                <small style={{ color: 'var(--color-text-muted)' }}>No stops configured on this route.</small>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Section C: Emergency Contact */}
      <section className="ctms-tp-section">
        <h2>
          <PhoneCall size={18} aria-hidden="true" />
          Section C: Emergency Contact
        </h2>
        <div className="ctms-tp-grid">
          <label>
            Emergency Contact Name *
            <input
              name="emergency_contact_name"
              value={values.emergency_contact_name}
              onChange={handleChange}
              placeholder="Parent / Guardian / Spouse name"
            />
            {errEl('emergency_contact_name')}
          </label>

          <label>
            Relationship *
            <input
              name="emergency_contact_relationship"
              value={values.emergency_contact_relationship}
              onChange={handleChange}
              placeholder="e.g., Father, Mother, Spouse"
            />
            {errEl('emergency_contact_relationship')}
          </label>

          <label>
            Contact Phone Number *
            <input
              name="emergency_contact_phone"
              value={values.emergency_contact_phone}
              onChange={handleChange}
              placeholder="+91 9876543210"
            />
            {errEl('emergency_contact_phone')}
          </label>
        </div>
      </section>

      {/* Section D: Confirmation */}
      <section className="ctms-tp-section">
        <h2>
          <CheckCircle2 size={18} aria-hidden="true" />
          Section D: Review &amp; Confirmation
        </h2>
        <dl className="ctms-tp-dl" style={{ marginBottom: '1rem' }}>
          <div>
            <dt>Applicant</dt>
            <dd>{user?.full_name} ({user?.role})</dd>
          </div>
          <div>
            <dt>Selected Route</dt>
            <dd>{selectedRoute ? `${selectedRoute.route_code} — ${selectedRoute.route_name}` : 'Not selected'}</dd>
          </div>
          <div>
            <dt>Boarding Stop</dt>
            <dd>{selectedBoardingStop ? selectedBoardingStop.stop_name : 'Not selected'}</dd>
          </div>
          <div>
            <dt>Drop-off Stop</dt>
            <dd>{selectedDropoffStop ? selectedDropoffStop.stop_name : 'Route Destination'}</dd>
          </div>
          <div>
            <dt>Selected Schedule</dt>
            <dd>
              {selectedSchedule
                ? `${selectedSchedule.schedule_code} (${selectedSchedule.departure_time})`
                : 'Not selected'}
            </dd>
          </div>
          <div>
            <dt>Requested Transport Period</dt>
            <dd>
              {values.academic_period || '—'} ({values.transport_start_date || '—'} to {values.transport_end_date || '—'})
            </dd>
          </div>
        </dl>

        <label className="ctms-tp-confirm-check">
          <input
            type="checkbox"
            name="confirmed_accuracy"
            checked={values.confirmed_accuracy}
            onChange={handleChange}
          />
          <span>
            I confirm that all applicant, route, stop, schedule, and emergency contact details provided are accurate.
          </span>
        </label>
        {errEl('confirmed_accuracy')}
      </section>

      <div className="ctms-tp-actions" style={{ justifyContent: 'flex-end' }}>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
        )}
        {!isRenewal && onSaveDraft && (
          <Button
            type="button"
            variant="outline"
            onClick={() => handleAction(false)}
            disabled={submitting}
          >
            Save as Draft
          </Button>
        )}
        <Button type="submit" disabled={submitting}>
          {submitting
            ? 'Submitting...'
            : isRenewal
              ? 'Submit Renewal Application'
              : 'Submit Transport Application'}
        </Button>
      </div>
    </form>
  );
}
