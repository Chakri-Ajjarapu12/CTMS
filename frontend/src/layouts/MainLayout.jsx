import { WifiOff } from 'lucide-react';
import Header from '../components/layout/Header';
import Footer from '../components/layout/Footer';
import { useSystemStatus } from '../context/SystemStatusContext';
import './MainLayout.css';

/**
 * Shared application shell wrapping pages with Header, offline notice, and Footer.
 */
export function MainLayout({ children }) {
  const { isOnline } = useSystemStatus();

  return (
    <div className="ctms-layout">
      <Header />

      {!isOnline && (
        <div className="ctms-layout__offline-banner" role="status" aria-live="polite">
          <WifiOff size={16} aria-hidden="true" />
          <span>You are offline. Live API updates will resume once connectivity returns.</span>
        </div>
      )}

      <main className="ctms-layout__main">{children}</main>

      <Footer />
    </div>
  );
}

export default MainLayout;
