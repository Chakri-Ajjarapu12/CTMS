import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, KeyRound, Mail } from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import { forgotPasswordRequest } from '../../services/authService';
import './Auth.css';

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [confirmation, setConfirmation] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage('');
    setConfirmation('');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await forgotPasswordRequest(email.trim().toLowerCase());
      setConfirmation(
        response?.message ||
          'If an account with that email exists, a password reset link has been prepared.'
      );
    } catch (error) {
      setErrorMessage(error.message || 'Unable to process request right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="auth-page">
      <Card padding="spacious" className="auth-card">
        <div className="auth-header">
          <span className="auth-mark" aria-hidden="true">
            <KeyRound size={24} />
          </span>
          <h1 className="auth-title">Forgot Password</h1>
          <p className="auth-subtitle">
            Enter your registered email address and we will prepare a single-use password reset
            link.
          </p>
        </div>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          {errorMessage && (
            <div className="auth-alert auth-alert--error" role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          {confirmation && (
            <div className="auth-alert auth-alert--success" role="status">
              <CheckCircle2 size={18} aria-hidden="true" />
              <span>{confirmation}</span>
            </div>
          )}

          <div className="auth-field">
            <label htmlFor="forgot-email" className="auth-label">
              Email Address
            </label>
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              placeholder="name@aitam.edu"
              className="auth-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <Button type="submit" variant="primary" size="lg" fullWidth disabled={submitting}>
            <Mail size={18} aria-hidden="true" />
            {submitting ? 'Sending Request...' : 'Send Reset Link'}
          </Button>
        </form>

        <div className="auth-footer">
          <Link to="/login" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <ArrowLeft size={15} aria-hidden="true" />
            Back to Sign In
          </Link>
        </div>
      </Card>
    </section>
  );
}

export default ForgotPassword;
