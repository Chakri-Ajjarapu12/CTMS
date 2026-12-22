const { pool, closeDatabasePool } = require('../src/config/database');
const logger = require('../src/utils/logger');

const INITIAL_ROLES = [
  {
    role_name: 'ADMIN',
    description: 'Transport administrators managing fleet, routes, schedules, bookings, and analytics.',
  },
  {
    role_name: 'STUDENT',
    description: 'Students viewing bus routes, stop timings, live locations, and delay alerts.',
  },
  {
    role_name: 'DRIVER',
    description: 'Drivers viewing assigned trips and sharing live GPS location while active.',
  },
  {
    role_name: 'STAFF',
    description: 'Faculty and staff checking vehicle availability and requesting institutional transport.',
  },
];

/**
 * Idempotently seeds the four initial CTMS roles.
 * Does not create any default users, hardcoded passwords, or fake operational data.
 */
async function seedRoles() {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    for (const role of INITIAL_ROLES) {
      await client.query(
        `
        INSERT INTO roles (role_name, description)
        VALUES ($1, $2)
        ON CONFLICT (role_name) DO NOTHING
        `,
        [role.role_name, role.description]
      );
    }

    const result = await client.query(
      'SELECT id, role_name, description FROM roles ORDER BY id ASC'
    );

    await client.query('COMMIT');

    logger.info(`Role seed complete. Total roles in database: ${result.rowCount}`);
    for (const row of result.rows) {
      logger.info(`  - [${row.id}] ${row.role_name}`);
    }
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await closeDatabasePool();
  }
}

seedRoles().catch((error) => {
  logger.error('Seeding failed.', { message: error.message });
  process.exit(1);
});
