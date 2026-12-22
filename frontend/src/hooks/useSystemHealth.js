import { useCallback, useEffect, useState } from 'react';
import { checkApiHealth } from '../services/api';

/**
 * Polls the CTMS backend health endpoint on demand and on initial mount.
 */
export function useSystemHealth() {
  const [status, setStatus] = useState({
    loading: true,
    reachable: false,
    success: false,
    database: 'checking',
    message: 'Checking CTMS backend and database status...',
    httpStatus: null,
    lastChecked: null,
  });

  const refresh = useCallback(async () => {
    setStatus((prev) => ({ ...prev, loading: true }));
    const result = await checkApiHealth();

    setStatus({
      loading: false,
      reachable: result.reachable,
      success: result.success,
      database: result.database,
      message: result.message,
      httpStatus: result.httpStatus,
      lastChecked: new Date(),
    });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { status, refresh };
}
