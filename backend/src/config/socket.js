const env = require('./env');
const { query } = require('./database');
const { verifyAccessToken } = require('../utils/tokenUtils');
const { isUuid } = require('../validators/transportValidator');
const trackingService = require('../services/trackingService');
const notificationService = require('../services/notificationService');
const attendanceService = require('../services/attendanceService');
const operationalIssueService = require('../services/operationalIssueService');
const logger = require('../utils/logger');

let ioInstance = null;

/**
 * Authenticates Socket.IO handshake using the short-lived JWT access token.
 */
async function authenticateSocket(socket, next) {
  try {
    const authToken = socket.handshake?.auth?.token;
    const headerAuth = socket.handshake?.headers?.authorization || '';
    const bearerMatch = String(headerAuth).match(/^Bearer\s+(.+)$/i);
    const rawToken = (authToken || (bearerMatch ? bearerMatch[1] : '') || '').trim();

    if (!rawToken) {
      return next(new Error('Authentication required.'));
    }

    const payload = verifyAccessToken(rawToken);
    if (!payload?.sub || !payload?.role) {
      return next(new Error('Invalid authentication token.'));
    }

    const userRes = await query(
      `SELECT u.id, u.full_name, u.email, u.is_active, u.account_status, r.role_name
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.id = $1 LIMIT 1`,
      [payload.sub]
    );
    if (
      !userRes.rowCount ||
      !userRes.rows[0].is_active ||
      (userRes.rows[0].account_status && userRes.rows[0].account_status !== 'ACTIVE')
    ) {
      return next(new Error('Account inactive, suspended, or unavailable.'));
    }

    const u = userRes.rows[0];
    socket.user = {
      id: u.id,
      full_name: u.full_name,
      email: u.email,
      role: u.role_name,
    };
    socket.data = socket.data || {};
    socket.data.tokenExpMs = payload.exp ? payload.exp * 1000 : null;
    socket.data.lastStatusCheckMs = Date.now();
    return next();
  } catch (err) {
    return next(new Error('Authentication failed.'));
  }
}

/**
 * Authorizes a socket to join a trip tracking room strictly based on server-side database checks.
 */
async function authorizeAndJoinTripRoom(socket, tripId) {
  if (!isUuid(tripId)) {
    socket.emit('tracking:error', { code: 'INVALID_TRIP_ID', message: 'Invalid trip ID.' });
    return false;
  }

  const detail = await trackingService.getTripTrackingDetail(tripId, socket.user);
  if (socket.user.role === 'ADMIN' || socket.user.role === 'DRIVER') {
    await socket.join(`trip:${tripId}`);
  } else {
    await socket.join(`passenger:trip:${tripId}`);
  }

  socket.emit('tracking:subscribed', {
    trip_id: tripId,
    tracking_status: detail.trip?.tracking_status || 'NOT_STARTED',
  });
  return true;
}

/**
 * Ensures an already-connected socket's JWT has not expired and account remains ACTIVE.
 */
async function assertSocketSessionActive(socket) {
  if (socket.data?.tokenExpMs && Date.now() >= socket.data.tokenExpMs) {
    if (typeof socket.disconnect === 'function') socket.disconnect(true);
    throw Object.assign(new Error('Access token expired. Reconnect with a refreshed token.'), { statusCode: 401 });
  }
  const lastCheck = socket.data?.lastStatusCheckMs || 0;
  if (Date.now() - lastCheck > 30000) {
    const res = await query(
      `SELECT is_active, account_status FROM users WHERE id = $1 LIMIT 1`,
      [socket.user.id]
    );
    if (
      !res.rowCount ||
      !res.rows[0].is_active ||
      (res.rows[0].account_status && res.rows[0].account_status !== 'ACTIVE')
    ) {
      if (typeof socket.disconnect === 'function') socket.disconnect(true);
      throw Object.assign(new Error('Account inactive or suspended.'), { statusCode: 403 });
    }
    socket.data.lastStatusCheckMs = Date.now();
  }
}

/**
 * Per-socket sliding-window rate limiter (60 GPS updates per 60s) matching REST limits.
 */
function enforceSocketLocationRateLimit(socket) {
  const now = Date.now();
  if (!Array.isArray(socket.data.locTimestamps)) {
    socket.data.locTimestamps = [];
  }
  socket.data.locTimestamps = socket.data.locTimestamps.filter((ts) => now - ts < 60000);
  if (socket.data.locTimestamps.length >= 60) {
    throw Object.assign(new Error('GPS socket rate limit exceeded. Slow down location updates.'), {
      statusCode: 429,
    });
  }
  socket.data.locTimestamps.push(now);
}

/**
 * Attaches all Socket.IO tracking event handlers to an authenticated socket.
 */
function attachSocketHandlers(io, socket) {
  socket.join(`user:${socket.user.id}`);
  if (socket.user.role === 'ADMIN') {
    socket.join('admin:tracking');
  }

  const replyErr = (ack, err) => {
    const payload = {
      code: err.statusCode || 400,
      message: err.message || 'Tracking operation failed.',
    };
    socket.emit('tracking:error', payload);
    if (typeof ack === 'function') ack({ success: false, ...payload });
  };

  socket.on('tracking:subscribe', async (data = {}, ack) => {
    try {
      await assertSocketSessionActive(socket);
      const ok = await authorizeAndJoinTripRoom(socket, data.trip_id);
      if (typeof ack === 'function') ack({ success: ok });
    } catch (err) {
      replyErr(ack, err);
    }
  });

  socket.on('tracking:unsubscribe', (data = {}) => {
    if (data.trip_id && isUuid(data.trip_id)) {
      socket.leave(`trip:${data.trip_id}`);
      socket.leave(`passenger:trip:${data.trip_id}`);
    }
  });

  socket.on('tracking:start', async (data = {}, ack) => {
    try {
      await assertSocketSessionActive(socket);
      if (socket.user.role !== 'DRIVER') {
        throw Object.assign(new Error('Only drivers can start trip tracking.'), { statusCode: 403 });
      }
      if (!isUuid(data.trip_id)) {
        throw Object.assign(new Error('Valid trip_id is required.'), { statusCode: 400 });
      }
      const detail = await trackingService.startTracking(data.trip_id, socket.user.id);
      socket.data.activeTripId = data.trip_id;
      await socket.join(`trip:${data.trip_id}`);
      if (typeof ack === 'function') ack({ success: true, data: detail });
    } catch (err) {
      replyErr(ack, err);
    }
  });

  socket.on('tracking:location', async (data = {}, ack) => {
    try {
      await assertSocketSessionActive(socket);
      if (socket.user.role !== 'DRIVER') {
        throw Object.assign(new Error('Only drivers can submit GPS locations.'), { statusCode: 403 });
      }
      if (!isUuid(data.trip_id)) {
        throw Object.assign(new Error('Valid trip_id is required.'), { statusCode: 400 });
      }
      enforceSocketLocationRateLimit(socket);
      const result = await trackingService.recordLocationUpdate(data.trip_id, socket.user.id, data);
      socket.data.activeTripId = data.trip_id;
      if (typeof ack === 'function') ack({ success: true, data: result });
    } catch (err) {
      replyErr(ack, err);
    }
  });

  socket.on('tracking:pause', async (data = {}, ack) => {
    try {
      await assertSocketSessionActive(socket);
      if (socket.user.role !== 'DRIVER') {
        throw Object.assign(new Error('Only drivers can pause tracking.'), { statusCode: 403 });
      }
      if (!isUuid(data.trip_id)) {
        throw Object.assign(new Error('Valid trip_id is required.'), { statusCode: 400 });
      }
      const detail = await trackingService.pauseTracking(data.trip_id, socket.user.id, data.reason);
      if (typeof ack === 'function') ack({ success: true, data: detail });
    } catch (err) {
      replyErr(ack, err);
    }
  });

  socket.on('tracking:resume', async (data = {}, ack) => {
    try {
      await assertSocketSessionActive(socket);
      if (socket.user.role !== 'DRIVER') {
        throw Object.assign(new Error('Only drivers can resume tracking.'), { statusCode: 403 });
      }
      if (!isUuid(data.trip_id)) {
        throw Object.assign(new Error('Valid trip_id is required.'), { statusCode: 400 });
      }
      const detail = await trackingService.resumeTracking(data.trip_id, socket.user.id);
      if (typeof ack === 'function') ack({ success: true, data: detail });
    } catch (err) {
      replyErr(ack, err);
    }
  });

  socket.on('tracking:stop', async (data = {}, ack) => {
    try {
      await assertSocketSessionActive(socket);
      if (socket.user.role !== 'DRIVER') {
        throw Object.assign(new Error('Only drivers can stop tracking.'), { statusCode: 403 });
      }
      if (!isUuid(data.trip_id)) {
        throw Object.assign(new Error('Valid trip_id is required.'), { statusCode: 400 });
      }
      const detail = await trackingService.stopTracking(data.trip_id, socket.user.id, {
        complete_trip: data.complete_trip !== false,
        reason: data.reason,
      });
      if (socket.data.activeTripId === data.trip_id) {
        socket.data.activeTripId = null;
      }
      if (typeof ack === 'function') ack({ success: true, data: detail });
    } catch (err) {
      replyErr(ack, err);
    }
  });

  socket.on('disconnect', async () => {
    if (socket.user?.role === 'DRIVER' && socket.data?.activeTripId) {
      await trackingService
        .markConnectionLost(socket.data.activeTripId, socket.user.id, 'Driver Socket.IO disconnected')
        .catch(() => {});
    }
  });
}

/**
 * Initializes the Socket.IO server on the shared HTTP server.
 * Gracefully logs if the socket.io package has not been installed yet.
 */
function initSocketServer(httpServer) {
  let SocketIOServer;
  try {
    ({ Server: SocketIOServer } = require('socket.io'));
  } catch (err) {
    logger.warn('socket.io package is not installed yet. Run `npm install` in backend/ to enable WebSockets.', {
      message: err.message,
    });
    return null;
  }

  ioInstance = new SocketIOServer(httpServer, {
    cors: {
      origin: env.allowedOrigins,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  ioInstance.use(authenticateSocket);

  ioInstance.on('connection', (socket) => {
    attachSocketHandlers(ioInstance, socket);
  });

  trackingService.registerTrackingBroadcaster((tripId, eventName, payload) => {
    if (!ioInstance) return;
    ioInstance
      .to('admin:tracking')
      .to(`trip:${tripId}`)
      .to(`passenger:trip:${tripId}`)
      .emit(eventName, payload);
  });

  notificationService.registerRealtimeEmitter((userId, eventName, payload) => {
    if (!ioInstance) return;
    ioInstance.to(`user:${userId}`).emit(eventName, payload);
  });

  attendanceService.registerAttendanceBroadcaster((tripId, passengerUserId, eventName, payload) => {
    if (!ioInstance) return;
    const rooms = ioInstance.to('admin:tracking').to(`trip:${tripId}`);
    if (passengerUserId) {
      rooms.to(`user:${passengerUserId}`).emit(eventName, payload);
    } else {
      rooms.emit(eventName, payload);
    }
  });

  operationalIssueService.registerIssueBroadcaster((tripId, eventName, payload) => {
    if (!ioInstance) return;
    if (eventName === 'trip:delayed') {
      ioInstance
        .to('admin:tracking')
        .to(`trip:${tripId}`)
        .to(`passenger:trip:${tripId}`)
        .emit(eventName, payload);
    } else {
      ioInstance.to('admin:tracking').to(`trip:${tripId}`).emit(eventName, payload);
    }
  });

  logger.info('Socket.IO live tracking server initialized.');
  return ioInstance;
}

function getSocketServer() {
  return ioInstance;
}

module.exports = {
  initSocketServer,
  getSocketServer,
  authenticateSocket,
  authorizeAndJoinTripRoom,
  attachSocketHandlers,
};
