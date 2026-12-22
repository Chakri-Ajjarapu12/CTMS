import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { setAccessToken, setSessionExpiredHandler } from '../services/api';
import { disconnectTrackingSocket } from '../services/socketService';
import {
  getMeRequest,
  getRoleDashboardPath,
  loginRequest,
  logoutRequest,
  refreshRequest,
  registerRequest,
} from '../services/authService';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isInitializing, setIsInitializing] = useState(true);

  const clearAuthState = useCallback(() => {
    setAccessToken(null);
    disconnectTrackingSocket();
    setUser(null);
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(clearAuthState);
    return () => setSessionExpiredHandler(null);
  }, [clearAuthState]);

  // Restore session cleanly via HttpOnly refresh cookie using single-flight refresh mutex.

  // Restore session via HttpOnly refresh cookie.
  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const result = await refreshRequest();

        if (active && result?.user) {
          setUser(result.user);
        }
      } catch {
        if (active) {
          clearAuthState();
        }
      } finally {
        if (active) {
          setIsInitializing(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [clearAuthState]);


  const login = useCallback(async ({ email, password, rememberMe }) => {
    const response = await loginRequest({
      email,
      password,
      remember_me: Boolean(rememberMe),
    });
    const authenticatedUser = response?.data?.user || null;
    setUser(authenticatedUser);
    return authenticatedUser;
  }, []);

  const register = useCallback(async (payload) => {
    return registerRequest(payload);
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } finally {
      clearAuthState();
    }
  }, [clearAuthState]);

  const refreshUser = useCallback(async () => {
    const response = await getMeRequest();
    const freshUser = response?.data?.user || null;
    setUser(freshUser);
    return freshUser;
  }, []);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isInitializing,
      dashboardPath: user ? getRoleDashboardPath(user.role) : '/login',
      login,
      register,
      logout,
      refreshUser,
      clearAuthState,
    }),
    [user, isInitializing, login, register, logout, refreshUser, clearAuthState]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
