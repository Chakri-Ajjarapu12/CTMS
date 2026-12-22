import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Bus,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  UserPlus,
  Users,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import { useAuth } from '../../hooks/useAuth';
import './Auth.css';

const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/;

const INITIAL_FORM = {
  full_name: '',
  email: '',
  phone: '',
  password: '',
  confirm_password: '',
  // Student fields
  student_registration_number: '',
  academic_year: '',
  semester: '',
  section: '',
  // Shared
  department: '',
  // Staff fields
  employee_id: '',
  designation: '',
  accept_terms: false,
};

export function Register() {
  const { register } = useAuth();
  // Only STUDENT and STAFF are publicly selectable. ADMIN and DRIVER are institution-provisioned.
  const [role, setRole] = useState('STUDENT');
  const [form, setForm] = useState(INITIAL_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const updateField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const validate = () => {
    const errors = {};
    if (form.full_name.trim().length < 2) errors.full_name = 'Enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      errors.email = 'Enter a valid email address.';
    }
    if (!/^\+?[0-9\s\-()]{10,18}$/.test(form.phone.trim())) {
      errors.phone = 'Enter a valid phone number.';
    }
    if (!STRONG_PASSWORD_REGEX.test(form.password)) {
      errors.password = 'Min 8 chars with uppercase, lowercase, number, and symbol.';
    }
    if (form.confirm_password !== form.password) {
      errors.confirm_password = 'Passwords do not match.';
    }
    if (form.department.trim().length < 2) errors.department = 'Department is required.';

    if (role === 'STUDENT') {
      if (form.student_registration_number.trim().length < 3) {
        errors.student_registration_number = 'Registration number is required.';
      }
      if (form.academic_year.trim().length < 2) {
        errors.academic_year = 'Academic year is required.';
      }
      const semNum = Number.parseInt(form.semester, 10);
      if (!Number.isInteger(semNum) || semNum < 1 || semNum > 12) {
        errors.semester = 'Enter a semester from 1 to 12.';
      }
      if (!form.section.trim()) {
        errors.section = 'Section is required.';
      }
    } else {
      if (form.employee_id.trim().length < 2) errors.employee_id = 'Employee ID is required.';
      if (form.designation.trim().length < 2) errors.designation = 'Designation is required.';
    }

    if (!form.accept_terms) {
      errors.accept_terms = 'Please acknowledge the terms and conditions.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (!validate()) {
      return;
    }

    const payload = {
      role,
      full_name: form.full_name.trim(),
      email: form.email.trim().toLowerCase(),
      phone: form.phone.trim(),
      password: form.password,
      confirm_password: form.confirm_password,
      department: form.department.trim(),
      accept_terms: form.accept_terms,
    };

    if (role === 'STUDENT') {
      payload.student_registration_number = form.student_registration_number.trim();
      payload.academic_year = form.academic_year.trim();
      payload.semester = Number.parseInt(form.semester, 10);
      payload.section = form.section.trim();
    } else {
      payload.employee_id = form.employee_id.trim();
      payload.designation = form.designation.trim();
    }

    setSubmitting(true);
    try {
      const response = await register(payload);
      setSuccessMessage(
        response?.message || 'Registration successful. Please proceed to sign in.'
      );
      setForm(INITIAL_FORM);
    } catch (error) {
      if (Array.isArray(error.errors) && error.errors.length > 0) {
        const mapped = {};
        for (const err of error.errors) {
          mapped[err.field] = err.message;
        }
        setFieldErrors(mapped);
      }
      setErrorMessage(error.message || 'Registration failed. Please check your entries.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="auth-page">
      <Card padding="spacious" className="auth-card auth-card--wide">
        <div className="auth-header">
          <span className="auth-mark" aria-hidden="true">
            <Bus size={26} />
          </span>
          <h1 className="auth-title">Create CTMS Account</h1>
          <p className="auth-subtitle">
            Register as an AITAM Student or Faculty/Staff member to access campus transport.
          </p>
        </div>

        {successMessage ? (
          <div className="auth-form">
            <div className="auth-alert auth-alert--success" role="status">
              <CheckCircle2 size={20} aria-hidden="true" />
              <span>{successMessage}</span>
            </div>
            <Button to="/login" variant="primary" size="lg" fullWidth>
              Proceed to Sign In
            </Button>
          </div>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {errorMessage && (
              <div className="auth-alert auth-alert--error" role="alert">
                <AlertCircle size={18} aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="auth-field">
              <span className="auth-label">Account Type</span>
              <div className="auth-role-tabs" role="tablist" aria-label="Registration account type">
                <button
                  type="button"
                  role="tab"
                  aria-selected={role === 'STUDENT'}
                  className={`auth-role-tab${role === 'STUDENT' ? ' auth-role-tab--active' : ''}`}
                  onClick={() => {
                    setRole('STUDENT');
                    setFieldErrors({});
                  }}
                >
                  <GraduationCap size={18} aria-hidden="true" />
                  Student
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={role === 'STAFF'}
                  className={`auth-role-tab${role === 'STAFF' ? ' auth-role-tab--active' : ''}`}
                  onClick={() => {
                    setRole('STAFF');
                    setFieldErrors({});
                  }}
                >
                  <Users size={18} aria-hidden="true" />
                  Faculty &amp; Staff
                </button>
              </div>
            </div>

            <div className="auth-grid auth-grid--two">
              <div className="auth-field">
                <label htmlFor="reg-name" className="auth-label">
                  Full Name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  autoComplete="name"
                  className={`auth-input${fieldErrors.full_name ? ' auth-input--invalid' : ''}`}
                  value={form.full_name}
                  onChange={(e) => updateField('full_name', e.target.value)}
                  required
                />
                {fieldErrors.full_name && (
                  <span className="auth-field-error">{fieldErrors.full_name}</span>
                )}
              </div>

              <div className="auth-field">
                <label htmlFor="reg-phone" className="auth-label">
                  Phone Number
                </label>
                <input
                  id="reg-phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="+91 9876543210"
                  className={`auth-input${fieldErrors.phone ? ' auth-input--invalid' : ''}`}
                  value={form.phone}
                  onChange={(e) => updateField('phone', e.target.value)}
                  required
                />
                {fieldErrors.phone && (
                  <span className="auth-field-error">{fieldErrors.phone}</span>
                )}
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="reg-email" className="auth-label">
                Email Address
              </label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                placeholder="name@aitam.edu"
                className={`auth-input${fieldErrors.email ? ' auth-input--invalid' : ''}`}
                value={form.email}
                onChange={(e) => updateField('email', e.target.value)}
                required
              />
              {fieldErrors.email && <span className="auth-field-error">{fieldErrors.email}</span>}
            </div>

            <div className="auth-section-divider">
              {role === 'STUDENT' ? 'Student Details' : 'Faculty & Staff Details'}
            </div>

            {role === 'STUDENT' ? (
              <div className="auth-grid auth-grid--two">
                <div className="auth-field">
                  <label htmlFor="reg-student-no" className="auth-label">
                    Registration Number
                  </label>
                  <input
                    id="reg-student-no"
                    type="text"
                    placeholder="e.g. 23A51A0501"
                    className={`auth-input${fieldErrors.student_registration_number ? ' auth-input--invalid' : ''}`}
                    value={form.student_registration_number}
                    onChange={(e) => updateField('student_registration_number', e.target.value)}
                    required
                  />
                  {fieldErrors.student_registration_number && (
                    <span className="auth-field-error">
                      {fieldErrors.student_registration_number}
                    </span>
                  )}
                </div>

                <div className="auth-field">
                  <label htmlFor="reg-department" className="auth-label">
                    Department
                  </label>
                  <input
                    id="reg-department"
                    type="text"
                    placeholder="e.g. CSE"
                    className={`auth-input${fieldErrors.department ? ' auth-input--invalid' : ''}`}
                    value={form.department}
                    onChange={(e) => updateField('department', e.target.value)}
                    required
                  />
                  {fieldErrors.department && (
                    <span className="auth-field-error">{fieldErrors.department}</span>
                  )}
                </div>

                <div className="auth-field">
                  <label htmlFor="reg-year" className="auth-label">
                    Academic Year
                  </label>
                  <input
                    id="reg-year"
                    type="text"
                    placeholder="e.g. 2026-27"
                    className={`auth-input${fieldErrors.academic_year ? ' auth-input--invalid' : ''}`}
                    value={form.academic_year}
                    onChange={(e) => updateField('academic_year', e.target.value)}
                    required
                  />
                  {fieldErrors.academic_year && (
                    <span className="auth-field-error">{fieldErrors.academic_year}</span>
                  )}
                </div>

                <div className="auth-grid auth-grid--two">
                  <div className="auth-field">
                    <label htmlFor="reg-semester" className="auth-label">
                      Semester
                    </label>
                    <input
                      id="reg-semester"
                      type="number"
                      min="1"
                      max="12"
                      placeholder="1–12"
                      className={`auth-input${fieldErrors.semester ? ' auth-input--invalid' : ''}`}
                      value={form.semester}
                      onChange={(e) => updateField('semester', e.target.value)}
                      required
                    />
                    {fieldErrors.semester && (
                      <span className="auth-field-error">{fieldErrors.semester}</span>
                    )}
                  </div>

                  <div className="auth-field">
                    <label htmlFor="reg-section" className="auth-label">
                      Section
                    </label>
                    <input
                      id="reg-section"
                      type="text"
                      placeholder="e.g. A"
                      className={`auth-input${fieldErrors.section ? ' auth-input--invalid' : ''}`}
                      value={form.section}
                      onChange={(e) => updateField('section', e.target.value)}
                      required
                    />
                    {fieldErrors.section && (
                      <span className="auth-field-error">{fieldErrors.section}</span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="auth-grid auth-grid--two">
                <div className="auth-field">
                  <label htmlFor="reg-employee-id" className="auth-label">
                    Employee ID
                  </label>
                  <input
                    id="reg-employee-id"
                    type="text"
                    placeholder="e.g. EMP-1042"
                    className={`auth-input${fieldErrors.employee_id ? ' auth-input--invalid' : ''}`}
                    value={form.employee_id}
                    onChange={(e) => updateField('employee_id', e.target.value)}
                    required
                  />
                  {fieldErrors.employee_id && (
                    <span className="auth-field-error">{fieldErrors.employee_id}</span>
                  )}
                </div>

                <div className="auth-field">
                  <label htmlFor="reg-department" className="auth-label">
                    Department
                  </label>
                  <input
                    id="reg-department"
                    type="text"
                    placeholder="e.g. ECE"
                    className={`auth-input${fieldErrors.department ? ' auth-input--invalid' : ''}`}
                    value={form.department}
                    onChange={(e) => updateField('department', e.target.value)}
                    required
                  />
                  {fieldErrors.department && (
                    <span className="auth-field-error">{fieldErrors.department}</span>
                  )}
                </div>

                <div className="auth-field" style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor="reg-designation" className="auth-label">
                    Designation
                  </label>
                  <input
                    id="reg-designation"
                    type="text"
                    placeholder="e.g. Assistant Professor"
                    className={`auth-input${fieldErrors.designation ? ' auth-input--invalid' : ''}`}
                    value={form.designation}
                    onChange={(e) => updateField('designation', e.target.value)}
                    required
                  />
                  {fieldErrors.designation && (
                    <span className="auth-field-error">{fieldErrors.designation}</span>
                  )}
                </div>
              </div>
            )}

            <div className="auth-section-divider">Account Password</div>

            <div className="auth-grid auth-grid--two">
              <div className="auth-field">
                <label htmlFor="reg-password" className="auth-label">
                  Password
                </label>
                <div className="auth-input-wrap">
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    className={`auth-input auth-input--with-toggle${fieldErrors.password ? ' auth-input--invalid' : ''}`}
                    value={form.password}
                    onChange={(e) => updateField('password', e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="auth-password-toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {fieldErrors.password ? (
                  <span className="auth-field-error">{fieldErrors.password}</span>
                ) : (
                  <span className="auth-field-hint">
                    8+ chars with upper, lower, digit, and symbol.
                  </span>
                )}
              </div>

              <div className="auth-field">
                <label htmlFor="reg-confirm-password" className="auth-label">
                  Confirm Password
                </label>
                <div className="auth-input-wrap">
                  <input
                    id="reg-confirm-password"
                    type={showConfirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    className={`auth-input auth-input--with-toggle${fieldErrors.confirm_password ? ' auth-input--invalid' : ''}`}
                    value={form.confirm_password}
                    onChange={(e) => updateField('confirm_password', e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="auth-password-toggle"
                    onClick={() => setShowConfirm((prev) => !prev)}
                    aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                  >
                    {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {fieldErrors.confirm_password && (
                  <span className="auth-field-error">{fieldErrors.confirm_password}</span>
                )}
              </div>
            </div>

            <div className="auth-field">
              <label className="auth-checkbox">
                <input
                  type="checkbox"
                  checked={form.accept_terms}
                  onChange={(e) => updateField('accept_terms', e.target.checked)}
                />
                <span>
                  I confirm the provided details are accurate and agree to the institutional
                  transportation terms and usage policy.
                </span>
              </label>
              {fieldErrors.accept_terms && (
                <span className="auth-field-error">{fieldErrors.accept_terms}</span>
              )}
            </div>

            <Button type="submit" variant="primary" size="lg" fullWidth disabled={submitting}>
              <UserPlus size={18} aria-hidden="true" />
              {submitting ? 'Creating Account...' : 'Create Account'}
            </Button>
          </form>
        )}

        <div className="auth-footer">
          Already have an account? <Link to="/login">Sign in</Link>
        </div>
        <p className="auth-note">
          Driver and Administrator accounts are provisioned securely by the Transport Office.
        </p>
      </Card>
    </section>
  );
}

export default Register;
