import { io } from 'socket.io-client';
import { API_BASE_URL, getAccessToken, performTokenRefresh } from './api';

let socket = null;

function getSocketOrigin() {
  return API_BASE_URL.replace(/\/api\/?$/, '');
}

/**
 * Connects or returns the authenticated singleton Socket.IO client for live tracking.
 */
export function getOrConnectTrackingSocket() {
  const token = getAccessToken();
  if (!token) return null;

  if (socket) {
    socket.auth = { token };
    if (!socket.connected) {
      socket.connect();
    }
    return socket;
  }

  socket = io(getSocketOrigin(), {
    auth: { token },
    withCredentials: true,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1500,
    reconnectionDelayMax: 8000,
  });

  socket.on('connect_error', async (err) => {
    if (String(err.message || '').toLowerCase().includes('auth')) {
      try {
        const refreshed = await performTokenRefresh();
        if (refreshed?.accessToken && socket) {
          socket.auth = { token: refreshed.accessToken };
        }
      } catch {
        // Handled by AuthContext session expiry
      }
    }
  });

  return socket;
}

export function disconnectTrackingSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

export function emitTrackingEvent(eventName, payload) {
  return new Promise((resolve) => {
    const s = getOrConnectTrackingSocket();
    if (!s || !s.connected) {
      resolve({ success: false, offline: true });
      return;
    }
    s.emit(eventName, payload, (ack) => {
      resolve(ack || { success: true });
    });
  });
}

export function subscribeToTripRoom(tripId) {
  const s = getOrConnectTrackingSocket();
  if (!s || !tripId) return;
  if (s.connected) {
    s.emit('tracking:subscribe', { trip_id: tripId });
  } else {
    s.once('connect', () => {
      s.emit('tracking:subscribe', { trip_id: tripId });
    });
  }
}

export function unsubscribeFromTripRoom(tripId) {
  if (socket && socket.connected && tripId) {
    socket.emit('tracking:unsubscribe', { trip_id: tripId });
  }
}
