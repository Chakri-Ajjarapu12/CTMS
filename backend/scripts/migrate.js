const path = require('path');
const { runner } = require('node-pg-migrate');
const env = require('../src/config/env');
const logger = require('../src/utils/logger');

/**
 * Programmatic wrapper around node-pg-migrate that reuses backend/src/config/env.js.
 * Supports either DATABASE_URL or individual DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD variables.
 *
 * Usage:
 *   node scripts/migrate.js up [count]
 *   node scripts/migrate.js down [count]
 */
async function runMigrations() {
  const direction = (process.argv[2] || 'up').toLowerCase();
  const countArg = process.argv[3];

  if (direction !== 'up' && direction !== 'down') {
    throw new Error(`Invalid migration direction "${direction}". Use "up" or "down".`);
  }

  let count;
  if (countArg !== undefined) {
    const parsed = Number.parseInt(countArg, 10);
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new Error(`Invalid migration count "${countArg}". Expected a positive integer.`);
    }
    count = parsed;
  } else if (direction === 'down') {
    // Default rollback to 1 migration step for safety.
    count = 1;
  }

  const databaseUrl = env.databaseUrl
    ? env.databaseUrl
    : {
        host: env.db.host,
        port: env.db.port,
        database: env.db.database,
        user: env.db.user,
        password: env.db.password,
      };

  const options = {
    databaseUrl,
    dir: path.resolve(__dirname, '../migrations'),
    direction,
    migrationsTable: 'pgmigrations',
    singleTransaction: true,
    noLock: false,
    verbose: true,
    log: (msg) => logger.info(msg),
  };

  if (count !== undefined) {
    options.count = count;
  }

  logger.info(`Running node-pg-migrate (${direction}${count ? ` count=${count}` : ''})...`);
  const applied = await runner(options);

  if (applied.length === 0) {
    logger.info(`No migrations to run for direction "${direction}".`);
  } else {
    logger.info(
      `Successfully ran ${applied.length} migration(s): ${applied.map((m) => m.name).join(', ')}`
    );
  }
}

runMigrations().catch((error) => {
  logger.error('Migration execution failed.', { message: error.message });
  process.exit(1);
});
