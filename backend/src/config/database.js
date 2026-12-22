const { Pool } = require('pg');
const env = require('./env');
const logger = require('../utils/logger');

const baseSsl = env.db.ssl
  ? { ssl: { rejectUnauthorized: env.db.sslRejectUnauthorized } }
  : {};

const poolConfig = env.databaseUrl
  ? {
      connectionString: env.databaseUrl,
      ...baseSsl,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    }
  : {
      host: env.db.host,
      port: env.db.port,
      database: env.db.database,
      user: env.db.user,
      password: env.db.password,
      ...baseSsl,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    };

const pool = new Pool(poolConfig);

pool.on('error', (error) => {
  logger.error('Unexpected idle PostgreSQL client error.', {
    code: error.code || 'UNKNOWN',
    message: error.message,
  });
});

/**
 * Executes a parameterized query using the shared PostgreSQL connection pool.
 */
function query(text, params) {
  return pool.query(text, params);
}

/**
 * Verifies live PostgreSQL connectivity by running a lightweight query.
 * Returns status metadata without exposing credentials.
 */
async function testDatabaseConnection() {
  let client;
  try {
    client = await pool.connect();
    const result = await client.query(
      'SELECT current_database() AS database_name, NOW() AS server_time'
    );
    const row = result.rows[0];

    return {
      connected: true,
      databaseName: row.database_name,
      serverTime: row.server_time,
    };
  } catch (error) {
    return {
      connected: false,
      errorCode: error.code || 'CONNECTION_ERROR',
      errorMessage: error.message || 'Unable to connect to PostgreSQL.',
    };
  } finally {
    if (client) {
      client.release();
    }
  }
}

/**
 * Gracefully drains all pooled PostgreSQL connections during shutdown.
 */
async function closeDatabasePool() {
  await pool.end();
}

module.exports = {
  pool,
  query,
  testDatabaseConnection,
  closeDatabasePool,
};
