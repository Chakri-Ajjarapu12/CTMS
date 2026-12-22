import { useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Bus, LogOut, X } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { getNavigationForRole } from '../../config/navigation';
import './MobileNavigation.css';

export function MobileNavigation({ open, onClose }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const items = getNavigationForRole(user?.role);
  const primaryItems = items.filter((item) => item.mobilePrimary).slice(0, 4);

  useEffect(() => {
    if (!open) return undefined;
    const handleEsc = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  const handleLogout = async () => {
    onClose();
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <>
      {open && (
        <div
          className="ctms-drawer-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <aside className="ctms-drawer" role="dialog" aria-modal="true" aria-label="Mobile menu">
            <div className="ctms-drawer__header">
              <span className="ctms-drawer__brand">
                <Bus size={20} aria-hidden="true" />
                CTMS &bull; {user?.role}
              </span>
              <button
                type="button"
                className="ctms-drawer__close"
                onClick={onClose}
                aria-label="Close navigation menu"
              >
                <X size={20} />
              </button>
            </div>

            <nav className="ctms-drawer__nav" aria-label="Mobile role navigation">
              {items.map(({ label, to, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  end
                  onClick={onClose}
                  className={({ isActive }) =>
                    `ctms-drawer__link${isActive ? ' ctms-drawer__link--active' : ''}`
                  }
                >
                  <Icon size={19} aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>

            <div className="ctms-drawer__footer">
              <button type="button" className="ctms-drawer__logout" onClick={handleLogout}>
                <LogOut size={19} aria-hidden="true" />
                <span>Logout</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      <nav className="ctms-bottom-nav" aria-label="Quick mobile navigation">
        {primaryItems.map(({ label, to, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end
            className={({ isActive }) =>
              `ctms-bottom-nav__link${isActive ? ' ctms-bottom-nav__link--active' : ''}`
            }
          >
            <Icon size={19} aria-hidden="true" />
            <span>{label.split(' ')[0]}</span>
          </NavLink>
        ))}
      </nav>
    </>
  );
}

export default MobileNavigation;
