import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useSystemHealth } from '../hooks/useSystemHealth';

const SystemStatusContext = createContext(null);

/**
 * Shares live backend health and browser online/offline state across the application.
 */
export function SystemStatusProvider({ children }) {
  const { status, refresh } = useSystemHealth();
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const value = useMemo(
    () => ({
      health: status,
      refreshHealth: refresh,
      isOnline,
    }),
    [status, refresh, isOnline]
  );

  return (
    <SystemStatusContext.Provider value={value}>
      {children}
    </SystemStatusContext.Provider>
  );
}

export function useSystemStatus() {
  const context = useContext(SystemStatusContext);
  if (!context) {
    throw new Error('useSystemStatus must be used inside a SystemStatusProvider.');
  }
  return context;
}
