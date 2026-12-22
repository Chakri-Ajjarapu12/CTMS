import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, LayoutDashboard, LogOut, UserCircle } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { getUserInitials } from '../../config/navigation';
import './UserProfileMenu.css';

export function UserProfileMenu() {
  const { user, dashboardPath, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    const handleOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const role = String(user?.role || '').toUpperCase();
  const profilePath = role === 'ADMIN' ? '/admin/system/settings' : `/${role.toLowerCase()}/profile`;

  const handleLogout = async () => {
    setOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="ctms-profile-menu" ref={menuRef}>
      <button
        type="button"
        className="ctms-profile-menu__trigger"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="ctms-profile-menu__avatar" aria-hidden="true">
          {user?.profile_image ? (
            <img src={user.profile_image} alt="" />
          ) : (
            getUserInitials(user?.full_name)
          )}
        </span>
        <span className="ctms-profile-menu__info">
          <span className="ctms-profile-menu__name">{user?.full_name || 'Authenticated User'}</span>
          <span className="ctms-profile-menu__role">{role || 'MEMBER'}</span>
        </span>
        <ChevronDown size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
      </button>

      {open && (
        <div className="ctms-profile-menu__dropdown" role="menu">
          <div className="ctms-profile-menu__summary">
            <div className="ctms-profile-menu__name">{user?.full_name}</div>
            <div className="ctms-profile-menu__email">{user?.email}</div>
          </div>

          <button
            type="button"
            className="ctms-profile-menu__item"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              navigate(dashboardPath);
            }}
          >
            <LayoutDashboard size={16} aria-hidden="true" />
            My Dashboard
          </button>

          <button
            type="button"
            className="ctms-profile-menu__item"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              navigate(profilePath);
            }}
          >
            <UserCircle size={16} aria-hidden="true" />
            {role === 'ADMIN' ? 'Settings' : 'My Profile'}
          </button>

          <button
            type="button"
            className="ctms-profile-menu__item ctms-profile-menu__item--danger"
            role="menuitem"
            onClick={handleLogout}
          >
            <LogOut size={16} aria-hidden="true" />
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
}

export default UserProfileMenu;
