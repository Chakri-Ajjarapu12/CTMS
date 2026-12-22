import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bus, LayoutDashboard, LogIn, LogOut, Menu, UserPlus, X } from 'lucide-react';
import Navigation from './Navigation';
import Button from '../ui/Button';
import { useAuth } from '../../hooks/useAuth';
import './Header.css';

/**
 * Reusable institutional application header with auth controls and collapsible mobile navigation.
 */
export function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { isAuthenticated, dashboardPath, logout } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    const handleResize = () => {
      if (window.innerWidth >= 900) {
        setMenuOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="ctms-header">
      <div className="container ctms-header__bar">
        <Link
          to="/"
          className="ctms-header__brand"
          onClick={() => setMenuOpen(false)}
          aria-label="CTMS Home"
        >
          <span className="ctms-header__mark" aria-hidden="true">
            <Bus size={22} strokeWidth={2.2} />
          </span>
          <span className="ctms-header__brand-text">
            <span className="ctms-header__title">CTMS</span>
            <span className="ctms-header__subtitle">AITAM Campus Transport</span>
          </span>
        </Link>

        <div className="ctms-header__desktop-nav">
          <Navigation />
          {isAuthenticated ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Button to={dashboardPath} variant="navy" size="sm">
                <LayoutDashboard size={15} aria-hidden="true" />
                Dashboard
              </Button>
              <Button variant="outline" size="sm" onClick={handleLogout}>
                <LogOut size={15} aria-hidden="true" />
                Sign Out
              </Button>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Button to="/login" variant="outline" size="sm">
                <LogIn size={15} aria-hidden="true" />
                Sign In
              </Button>
              <Button to="/register" variant="primary" size="sm">
                <UserPlus size={15} aria-hidden="true" />
                Register
              </Button>
            </div>
          )}
        </div>

        <button
          type="button"
          className="ctms-header__toggle"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={menuOpen}
          aria-controls="mobile-navigation-panel"
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          {menuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {menuOpen && (
        <div id="mobile-navigation-panel" className="ctms-header__mobile-panel">
          <div className="container">
            <Navigation onNavigate={() => setMenuOpen(false)} />
            <div
              className="ctms-header__mobile-cta"
              style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
            >
              {isAuthenticated ? (
                <>
                  <Button
                    to={dashboardPath}
                    variant="navy"
                    fullWidth
                    onClick={() => setMenuOpen(false)}
                  >
                    <LayoutDashboard size={16} aria-hidden="true" />
                    Go to Dashboard
                  </Button>
                  <Button variant="outline" fullWidth onClick={handleLogout}>
                    <LogOut size={16} aria-hidden="true" />
                    Sign Out
                  </Button>
                </>
              ) : (
                <>
                  <Button to="/login" variant="outline" fullWidth onClick={() => setMenuOpen(false)}>
                    <LogIn size={16} aria-hidden="true" />
                    Sign In
                  </Button>
                  <Button
                    to="/register"
                    variant="primary"
                    fullWidth
                    onClick={() => setMenuOpen(false)}
                  >
                    <UserPlus size={16} aria-hidden="true" />
                    Create Account
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

export default Header;
