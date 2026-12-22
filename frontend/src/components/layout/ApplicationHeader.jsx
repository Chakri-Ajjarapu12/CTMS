import { Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import NotificationBell from './NotificationBell';
import UserProfileMenu from './UserProfileMenu';
import './ApplicationHeader.css';

export function ApplicationHeader({
  sidebarCollapsed,
  onToggleDesktopSidebar,
  onOpenMobileMenu,
  unreadNotifications = 0,
}) {
  return (
    <header className="ctms-topbar">
      <div className="ctms-topbar__left">
        <button
          type="button"
          className="ctms-topbar__menu-btn ctms-topbar__menu-btn--mobile"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
        >
          <Menu size={20} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="ctms-topbar__menu-btn ctms-topbar__menu-btn--desktop"
          onClick={onToggleDesktopSidebar}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen size={19} aria-hidden="true" />
          ) : (
            <PanelLeftClose size={19} aria-hidden="true" />
          )}
        </button>

        <div className="ctms-topbar__brand">
          <span className="ctms-topbar__title">CTMS Portal</span>
          <span className="ctms-topbar__college">
            Aditya Institute of Technology &amp; Management (AITAM)
          </span>
        </div>
      </div>

      <div className="ctms-topbar__right">
        <NotificationBell unreadCount={unreadNotifications} />
        <UserProfileMenu />
      </div>
    </header>
  );
}

export default ApplicationHeader;
