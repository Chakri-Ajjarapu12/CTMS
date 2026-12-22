import axios from 'axios';

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api'
).replace(/\/+$/, '');

// Keep the short-lived JWT access token strictly in memory (never in localStorage/sessionStorage).
let inMemoryAccessToken = null;
let sessionExpiredHandler = null;
let activeRefreshPromise = null;

const AUTH_ENDPOINTS_SKIP_REFRESH = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/verify-email',
  '/auth/resend-verification',
];

export function setAccessToken(token) {
  inMemoryAccessToken = token || null;
}

export function getAccessToken() {
  return inMemoryAccessToken;
}

export function setSessionExpiredHandler(handler) {
  sessionExpiredHandler = handler;
}

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Requested-With': 'CTMS-Web',
  },
});

function normalizeError(error) {
  const isNetworkError = !error.response;
  const status = error.response?.status ?? null;
  const data = error.response?.data ?? null;
  const message =
    data?.message ||
    (isNetworkError
      ? 'Unable to reach the CTMS backend server. Verify it is running.'
      : 'The request could not be completed.');

  const normalizedError = new Error(message);
  normalizedError.status = status;
  normalizedError.data = data;
  normalizedError.errors = Array.isArray(data?.errors) ? data.errors : [];
  normalizedError.isNetworkError = isNetworkError;
  return normalizedError;
}

/**
 * Single-flight refresh call shared across concurrent 401 retries and React mount restores.
 * Prevents multiple simultaneous refresh requests from triggering token-rotation conflicts.
 */
export async function performTokenRefresh() {
  if (!activeRefreshPromise) {
    activeRefreshPromise = apiClient
      .post('/auth/refresh')
      .then((response) => {
        const nextToken = response.data?.data?.access_token || null;
        const nextUser = response.data?.data?.user || null;
        setAccessToken(nextToken);
        return { accessToken: nextToken, user: nextUser };
      })
      .catch((error) => {
        setAccessToken(null);
        throw error;
      })
      .finally(() => {
        activeRefreshPromise = null;
      });
  }

  return activeRefreshPromise;
}

apiClient.interceptors.request.use((config) => {
  if (inMemoryAccessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const requestUrl = String(originalRequest?.url || '');
    const shouldSkipRefresh = AUTH_ENDPOINTS_SKIP_REFRESH.some((path) =>
      requestUrl.includes(path)
    );

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !shouldSkipRefresh &&
      inMemoryAccessToken
    ) {
      originalRequest._retry = true;
      try {
        const refreshed = await performTokenRefresh();
        if (refreshed.accessToken) {
          originalRequest.headers.Authorization = `Bearer ${refreshed.accessToken}`;
          return apiClient(originalRequest);
        }
      } catch (refreshError) {
        if (sessionExpiredHandler) {
          sessionExpiredHandler();
        }
        return Promise.reject(refreshError);
      }
    }

    if (
      error.response?.data instanceof Blob &&
      error.response.data.type &&
      error.response.data.type.includes('json')
    ) {
      try {
        const text = await error.response.data.text();
        error.response.data = JSON.parse(text);
      } catch {
        // leave blob untouched if malformed JSON
      }
    }

    return Promise.reject(normalizeError(error));
  }
);

/**
 * Fetches the API welcome payload from GET /api.
 */
export async function getApiRoot() {
  const response = await apiClient.get('/');
  return response.data;
}

/**
 * Verifies live backend and PostgreSQL connectivity via GET /api/health.
 * Returns normalized status even when the backend responds with HTTP 503.
 */
export async function checkApiHealth() {
  try {
    const response = await apiClient.get('/health');
    return {
      reachable: true,
      httpStatus: response.status,
      success: Boolean(response.data?.success),
      message: response.data?.message || 'CTMS backend is running',
      database: response.data?.database || 'unknown',
    };
  } catch (error) {
    if (!error.isNetworkError && error.data) {
      return {
        reachable: true,
        httpStatus: error.status,
        success: Boolean(error.data.success),
        message: error.data.message || error.message,
        database: error.data.database || 'disconnected',
      };
    }

    return {
      reachable: false,
      httpStatus: null,
      success: false,
      message: error.message,
      database: 'unreachable',
    };
  }
}

export { API_BASE_URL };
export default apiClient;
