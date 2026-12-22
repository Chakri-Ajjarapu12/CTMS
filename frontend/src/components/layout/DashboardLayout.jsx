import { useState } from 'react';
import { WifiOff } from 'lucide-react';
import DesktopSidebar from './DesktopSidebar';
import ApplicationHeader from './ApplicationHeader';
import MobileNavigation from './MobileNavigation';
import { useSystemStatus } from '../../context/SystemStatusContext';
import './DashboardLayout.css';

export function DashboardLayout({ children, unreadNotifications = 0 }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { isOnline } = useSystemStatus();

  return (
    <div className="ctms-dash-shell">
      <DesktopSidebar collapsed={sidebarCollapsed} />

      <div className="ctms-dash-body">
        <ApplicationHeader
          sidebarCollapsed={sidebarCollapsed}
          onToggleDesktopSidebar={() => setSidebarCollapsed((prev) => !prev)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          unreadNotifications={unreadNotifications}
        />

        {!isOnline && (
          <div className="ctms-dash-offline" role="status" aria-live="polite">
            <WifiOff size={15} aria-hidden="true" />
            <span>Offline mode — showing cached shell. Live API requests require connectivity.</span>
          </div>
        )}

        <main className="ctms-dash-main">{children}</main>
      </div>

      <MobileNavigation open={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} />
    </div>
  );
}

export default DashboardLayout;
