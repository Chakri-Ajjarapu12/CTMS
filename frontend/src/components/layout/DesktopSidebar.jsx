import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Bus, LogOut } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { getNavigationForRole } from '../../config/navigation';
import './DesktopSidebar.css';

export function DesktopSidebar({ collapsed = false }) {
  const { user, dashboardPath, logout } = useAuth();
  const navigate = useNavigate();
  const items = getNavigationForRole(user?.role);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <aside
      className={`ctms-sidebar${collapsed ? ' ctms-sidebar--collapsed' : ''}`}
      aria-label="Sidebar navigation"
    >
      <Link to={dashboardPath} className="ctms-sidebar__brand" title="CTMS Dashboard">
        <span className="ctms-sidebar__mark" aria-hidden="true">
          <Bus size={21} />
        </span>
        {!collapsed && (
          <span className="ctms-sidebar__brand-text">
            <span className="ctms-sidebar__name">CTMS</span>
            <span className="ctms-sidebar__role">{user?.role || 'PORTAL'}</span>
          </span>
        )}
      </Link>

      <nav className="ctms-sidebar__nav">
        {items.map(({ label, to, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end
            title={collapsed ? label : undefined}
            className={({ isActive }) =>
              `ctms-sidebar__link${isActive ? ' ctms-sidebar__link--active' : ''}`
            }
          >
            <Icon size={19} aria-hidden="true" />
            {!collapsed && <span>{label}</span>}
          </NavLink>
        ))}
      </nav>

      <div className="ctms-sidebar__footer">
        <button
          type="button"
          className="ctms-sidebar__logout"
          onClick={handleLogout}
          title={collapsed ? 'Logout' : undefined}
        >
          <LogOut size={19} aria-hidden="true" />
          {!collapsed && <span>Logout</span>}
        </button>
      </div>
    </aside>
  );
}

export default DesktopSidebar;
