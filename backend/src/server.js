const http = require('http');
const env = require('./config/env');
const app = require('./app');
const { testDatabaseConnection, closeDatabasePool } = require('./config/database');
const { initSocketServer } = require('./config/socket');
const trackingService = require('./services/trackingService');
const notificationService = require('./services/notificationService');
const announcementService = require('./services/announcementService');
const attendanceService = require('./services/attendanceService');
const logger = require('./utils/logger');

let server;
let staleInterval;
let retentionInterval;
let opsInterval;
let isShuttingDown = false;

async function startServer() {
  for (const warning of env.warnings) {
    logger.warn(warning);
  }

  const dbStatus = await testDatabaseConnection();
  if (dbStatus.connected) {
    logger.info(`PostgreSQL connected successfully (database: ${dbStatus.databaseName}).`);
  } else {
    logger.warn(
      `PostgreSQL is not reachable yet (${dbStatus.errorCode}: ${dbStatus.errorMessage}). ` +
        'The server will start so GET /api/health truthfully reports "disconnected" until the database is available.'
    );
  }

  server = http.createServer(app);
  initSocketServer(server);

  server.listen(env.port, () => {
    logger.info(`CTMS backend listening on http://localhost:${env.port} (${env.nodeEnv})`);
    logger.info(`Allowed CORS origins: ${env.allowedOrigins.join(', ')}`);
  });

  // Periodic stale GPS detection (every 15 seconds) & daily retention cleanup
  staleInterval = setInterval(() => {
    trackingService.detectStaleSessions().catch((err) => {
      logger.warn('Periodic stale tracking detection failed.', { message: err.message });
    });
  }, 15000);
  staleInterval.unref();

  retentionInterval = setInterval(() => {
    trackingService.cleanupExpiredLocationHistory().catch((err) => {
      logger.warn('Periodic GPS history cleanup failed.', { message: err.message });
    });
    notificationService.notifyExpiringPasses(7).catch((err) => {
      logger.warn('Periodic pass expiry reminder failed.', { message: err.message });
    });
  }, 24 * 60 * 60 * 1000);
  retentionInterval.unref();

  opsInterval = setInterval(() => {
    notificationService.retryPendingOutboxNotifications().catch(() => {});
    announcementService.publishDueScheduledAnnouncements().catch(() => {});
    attendanceService.detectMissedPickups().catch(() => {});
  }, 60 * 1000);
  opsInterval.unref();

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      logger.error(`Port ${env.port} is already in use. Stop the conflicting process or change PORT in backend/.env.`);
    } else {
      logger.error('Failed to start HTTP server.', { code: error.code, message: error.message });
    }
    process.exit(1);
  });
}

async function shutdown(signal) {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info(`Received ${signal}. Shutting down CTMS backend gracefully...`);
  if (staleInterval) clearInterval(staleInterval);
  if (retentionInterval) clearInterval(retentionInterval);
  if (opsInterval) clearInterval(opsInterval);

  const finish = async () => {
    try {
      await closeDatabasePool();
      logger.info('PostgreSQL connection pool closed.');
    } catch (error) {
      logger.error('Error while closing PostgreSQL pool.', { message: error.message });
    }
    process.exit(0);
  };

  if (server) {
    server.close(() => {
      finish();
    });
  } else {
    await finish();
  }
}

process.on('SIGINT', () => {
  shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});

startServer().catch((error) => {
  logger.error('Fatal error during backend startup.', { message: error.message });
  process.exit(1);
});
