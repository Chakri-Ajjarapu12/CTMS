import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Lock } from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import { resetPasswordRequest } from '../../services/authService';
import './Auth.css';

const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/;

export function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (!token) {
      setErrorMessage('Reset token is missing. Open the full link from your email.');
      return;
    }

    if (!STRONG_PASSWORD_REGEX.test(password)) {
      setErrorMessage(
        'Password must be 8–128 characters and include uppercase, lowercase, number, and symbol.'
      );
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Confirm password must match the new password.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await resetPasswordRequest({
        token,
        password,
        confirm_password: confirmPassword,
      });
      setSuccessMessage(
        response?.message || 'Password updated successfully. You can now sign in.'
      );
      setPassword('');
      setConfirmPassword('');
    } catch (error) {
      setErrorMessage(error.message || 'Invalid or expired password reset link.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="auth-page">
      <Card padding="spacious" className="auth-card">
        <div className="auth-header">
          <span className="auth-mark" aria-hidden="true">
            <Lock size={24} />
          </span>
          <h1 className="auth-title">Reset Password</h1>
          <p className="auth-subtitle">Choose a strong new password for your CTMS account.</p>
        </div>

        {!token ? (
          <div className="auth-form">
            <div className="auth-alert auth-alert--error" role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <span>
                This password reset link is missing a valid token. Please request a new reset
                link.
              </span>
            </div>
            <Button to="/forgot-password" variant="primary" fullWidth>
              Request New Reset Link
            </Button>
          </div>
        ) : successMessage ? (
          <div className="auth-form">
            <div className="auth-alert auth-alert--success" role="status">
              <CheckCircle2 size={18} aria-hidden="true" />
              <span>{successMessage}</span>
            </div>
            <Button to="/login" variant="primary" size="lg" fullWidth>
              Sign In with New Password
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
              <label htmlFor="reset-password" className="auth-label">
                New Password
              </label>
              <div className="auth-input-wrap">
                <input
                  id="reset-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  className="auth-input auth-input--with-toggle"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
              <span className="auth-field-hint">
                Minimum 8 characters with upper, lower, digit, and special character.
              </span>
            </div>

            <div className="auth-field">
              <label htmlFor="reset-confirm" className="auth-label">
                Confirm New Password
              </label>
              <div className="auth-input-wrap">
                <input
                  id="reset-confirm"
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  className="auth-input auth-input--with-toggle"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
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
            </div>

            <Button type="submit" variant="primary" size="lg" fullWidth disabled={submitting}>
              {submitting ? 'Updating Password...' : 'Reset Password'}
            </Button>
          </form>
        )}

        <div className="auth-footer">
          <Link to="/login">Back to Sign In</Link>
        </div>
      </Card>
    </section>
  );
}

export default ResetPassword;
