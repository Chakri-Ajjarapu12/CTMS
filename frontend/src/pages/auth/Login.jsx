import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Bus, Eye, EyeOff, LogIn } from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import { useAuth } from '../../hooks/useAuth';
import { getRoleDashboardPath } from '../../services/authService';
import './Auth.css';

export function Login() {
  const { login, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (isAuthenticated && user) {
      navigate(getRoleDashboardPath(user.role), { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  const validate = () => {
    const errors = {};
    if (!email.trim()) {
      errors.email = 'Email address is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = 'Enter a valid email address.';
    }

    if (!password) {
      errors.password = 'Password is required.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage('');

    if (!validate()) {
      return;
    }

    setSubmitting(true);
    try {
      const loggedInUser = await login({
        email: email.trim().toLowerCase(),
        password,
        rememberMe,
      });

      const targetPath = getRoleDashboardPath(loggedInUser.role);
      const fromPath = location.state?.from?.pathname;
      const safeTarget =
        fromPath && fromPath.startsWith(`/${loggedInUser.role.toLowerCase()}/`)
          ? fromPath
          : targetPath;

      navigate(safeTarget, { replace: true });
    } catch (error) {
      setErrorMessage(error.message || 'Unable to sign in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="auth-page">
      <div className="auth-showcase">
        <div className="auth-showcase__visual">
          <img
            src="/images/aitam-campus-buses.jpg"
            alt="AITAM campus academic block with college transport buses lined up along the campus driveway"
            className="auth-showcase__img"
          />
          <div className="auth-showcase__caption">
            <h2>AITAM Campus Transportation</h2>
            <p>
              Aditya Institute of Technology and Management — unified bus pass, schedule, and live fleet portal.
            </p>
          </div>
        </div>

        <Card padding="spacious" className="auth-card">
        <div className="auth-header">
          <span className="auth-mark" aria-hidden="true">
            <Bus size={26} />
          </span>
          <h1 className="auth-title">Sign in to CTMS</h1>
          <p className="auth-subtitle">
            College Transportation Management System &mdash; AITAM Campus Portal
          </p>
        </div>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          {errorMessage && (
            <div className="auth-alert auth-alert--error" role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="auth-field">
            <label htmlFor="login-email" className="auth-label">
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              className={`auth-input${fieldErrors.email ? ' auth-input--invalid' : ''}`}
              placeholder="name@aitam.edu"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: '' }));
              }}
              required
            />
            {fieldErrors.email && <span className="auth-field-error">{fieldErrors.email}</span>}
          </div>

          <div className="auth-field">
            <label htmlFor="login-password" className="auth-label">
              Password
            </label>
            <div className="auth-input-wrap">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                className={`auth-input auth-input--with-toggle${fieldErrors.password ? ' auth-input--invalid' : ''}`}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: '' }));
                }}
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
            {fieldErrors.password && (
              <span className="auth-field-error">{fieldErrors.password}</span>
            )}
          </div>

          <div className="auth-row">
            <label className="auth-checkbox">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              <span>Keep me signed in on this device</span>
            </label>

            <Link to="/forgot-password">Forgot password?</Link>
          </div>

          <Button type="submit" variant="primary" size="lg" fullWidth disabled={submitting}>
            <LogIn size={18} aria-hidden="true" />
            {submitting ? 'Signing in...' : 'Sign In'}
          </Button>
        </form>

        <div className="auth-footer">
          New Student or Faculty/Staff member? <Link to="/register">Create an account</Link>
        </div>
        <p className="auth-note">
          Uses secure HttpOnly refresh cookies and short-lived in-memory access tokens.
        </p>
      </Card>
      </div>
    </section>
  );
}

export default Login;
