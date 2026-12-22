import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, MailCheck } from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import { resendVerificationRequest, verifyEmailRequest } from '../../services/authService';
import './Auth.css';

export function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();
  const didRun = useRef(false);

  const [status, setStatus] = useState(token ? 'verifying' : 'idle');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!token || didRun.current) return;
    didRun.current = true;

    (async () => {
      try {
        const res = await verifyEmailRequest(token);
        setStatus('success');
        setMessage(res?.message || 'Email verified successfully.');
      } catch (error) {
        setStatus('error');
        setMessage(error.message || 'Verification link is invalid or expired.');
      }
    })();
  }, [token]);

  const handleResend = async (event) => {
    event.preventDefault();
    setMessage('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setMessage('Enter a valid email address.');
      return;
    }
    setResending(true);
    try {
      const res = await resendVerificationRequest(email.trim().toLowerCase());
      setStatus('resent');
      setMessage(res?.message || 'Verification request processed.');
    } catch (error) {
      setStatus('error');
      setMessage(error.message || 'Unable to resend verification link.');
    } finally {
      setResending(false);
    }
  };

  return (
    <section className="auth-page">
      <Card padding="spacious" className="auth-card">
        <div className="auth-header">
          <span className="auth-mark" aria-hidden="true">
            <MailCheck size={24} />
          </span>
          <h1 className="auth-title">Email Verification</h1>
          <p className="auth-subtitle">Confirm your email address to activate your CTMS access.</p>
        </div>

        <div className="auth-form">
          {status === 'verifying' && (
            <div className="auth-alert auth-alert--info" role="status">
              <span>Verifying your email token...</span>
            </div>
          )}

          {status === 'success' && (
            <>
              <div className="auth-alert auth-alert--success" role="status">
                <CheckCircle2 size={18} aria-hidden="true" />
                <span>{message}</span>
              </div>
              <Button to="/login" variant="primary" size="lg" fullWidth>
                Sign In
              </Button>
            </>
          )}

          {(status === 'error' || status === 'idle' || status === 'resent') && (
            <>
              {message && (
                <div
                  className={`auth-alert ${status === 'resent' ? 'auth-alert--success' : 'auth-alert--error'}`}
                  role={status === 'resent' ? 'status' : 'alert'}
                >
                  {status === 'resent' ? (
                    <CheckCircle2 size={18} aria-hidden="true" />
                  ) : (
                    <AlertCircle size={18} aria-hidden="true" />
                  )}
                  <span>{message}</span>
                </div>
              )}

              <form className="auth-form" onSubmit={handleResend} noValidate>
                <div className="auth-field">
                  <label htmlFor="resend-email" className="auth-label">
                    Resend verification link
                  </label>
                  <input
                    id="resend-email"
                    type="email"
                    placeholder="name@aitam.edu"
                    className="auth-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" variant="secondary" fullWidth disabled={resending}>
                  {resending ? 'Sending...' : 'Resend Verification Email'}
                </Button>
              </form>
            </>
          )}
        </div>

        <div className="auth-footer">
          <Link to="/login">Back to Sign In</Link>
        </div>
      </Card>
    </section>
  );
}

export default VerifyEmail;
