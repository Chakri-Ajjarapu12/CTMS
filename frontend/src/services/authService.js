import apiClient, { performTokenRefresh, setAccessToken } from './api';

export const ROLE_DASHBOARD_MAP = {
  ADMIN: '/admin/dashboard',
  STUDENT: '/student/dashboard',
  DRIVER: '/driver/dashboard',
  STAFF: '/staff/dashboard',
};

export function getRoleDashboardPath(role) {
  return ROLE_DASHBOARD_MAP[String(role || '').toUpperCase()] || '/';
}

export async function registerRequest(payload) {
  const response = await apiClient.post('/auth/register', payload);
  return response.data;
}

export async function loginRequest(credentials) {
  const response = await apiClient.post('/auth/login', credentials);
  const accessToken = response.data?.data?.access_token || null;
  setAccessToken(accessToken);
  return response.data;
}

export async function refreshRequest() {
  return performTokenRefresh();
}

export async function logoutRequest() {
  try {
    const response = await apiClient.post('/auth/logout');
    return response.data;
  } finally {
    setAccessToken(null);
  }
}

export async function getMeRequest() {
  const response = await apiClient.get('/auth/me');
  return response.data;
}

export async function forgotPasswordRequest(email) {
  const response = await apiClient.post('/auth/forgot-password', { email });
  return response.data;
}

export async function resetPasswordRequest(payload) {
  const response = await apiClient.post('/auth/reset-password', payload);
  return response.data;
}

export async function verifyEmailRequest(token) {
  const response = await apiClient.post('/auth/verify-email', { token });
  return response.data;
}

export async function resendVerificationRequest(email) {
  const response = await apiClient.post('/auth/resend-verification', { email });
  return response.data;
}
