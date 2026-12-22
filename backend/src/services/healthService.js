const { pool, testDatabaseConnection } = require('../config/database');
const logger = require('../utils/logger');

/**
 * Basic liveness/health check endpoint payload.
 */
async function getHealthStatus() {
  const dbStatus = await testDatabaseConnection();

  if (dbStatus.connected) {
    return {
      httpStatus: 200,
      payload: {
        success: true,
        message: 'CTMS backend is running',
        database: 'connected',
      },
    };
  }

  logger.error('Health check failed to reach PostgreSQL.', {
    code: dbStatus.errorCode,
    reason: dbStatus.errorMessage,
  });

  return {
    httpStatus: 503,
    payload: {
      success: false,
      message: 'CTMS backend is running, but database connection failed',
      database: 'disconnected',
    },
  };
}

/**
 * Readiness probe verifying database connectivity, schema migrations, and process state.
 * Never exposes credentials or internal stack traces.
 */
async function getReadinessStatus() {
  const dbStatus = await testDatabaseConnection();
  if (!dbStatus.connected) {
    return {
      httpStatus: 503,
      payload: {
        success: false,
        ready: false,
        message: 'Database dependency is unavailable.',
        checks: { database: 'disconnected', migrations: 'unknown' },
      },
    };
  }

  try {
    const migRes = await pool.query(`SELECT COUNT(*)::INTEGER AS count FROM pgmigrations`);
    return {
      httpStatus: 200,
      payload: {
        success: true,
        ready: true,
        message: 'CTMS API is ready to serve requests.',
        uptime_seconds: Math.floor(process.uptime()),
        checks: {
          database: 'connected',
          migrations_applied: migRes.rows[0].count,
        },
      },
    };
  } catch {
    return {
      httpStatus: 503,
      payload: {
        success: false,
        ready: false,
        message: 'Database schema migrations table is missing or inaccessible.',
        checks: { database: 'connected', migrations: 'uninitialized' },
      },
    };
  }
}

module.exports = {
  getHealthStatus,
  getReadinessStatus,
};
