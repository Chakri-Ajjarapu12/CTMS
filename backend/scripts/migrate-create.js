const fs = require('fs');
const path = require('path');
const logger = require('../src/utils/logger');

/**
 * Creates a new versioned CommonJS migration file compatible with node-pg-migrate.
 *
 * Usage:
 *   npm run migrate:create -- add_example_column
 */
function createMigrationFile() {
  const rawName = process.argv.slice(2).join('_').trim();

  if (!rawName) {
    throw new Error('Please provide a migration name. Example: npm run migrate:create -- add_notes_to_trips');
  }

  const sanitizedName = rawName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  if (!sanitizedName) {
    throw new Error(`Invalid migration name "${rawName}". Use alphanumeric characters and underscores.`);
  }

  const migrationsDir = path.resolve(__dirname, '../migrations');
  if (!fs.existsSync(migrationsDir)) {
    fs.mkdirSync(migrationsDir, { recursive: true });
  }

  const existingFiles = fs.readdirSync(migrationsDir).filter((file) => /^\d+_/.test(file));
  const highestNumber = existingFiles.reduce((max, file) => {
    const num = Number.parseInt(file.split('_')[0], 10);
    return Number.isInteger(num) && num > max ? num : max;
  }, 0);

  const nextPrefix = String(highestNumber + 1).padStart(3, '0');
  const fileName = `${nextPrefix}_${sanitizedName}.js`;
  const filePath = path.join(migrationsDir, fileName);

  const template = `/* eslint-disable camelcase */

exports.shorthands = undefined;

/**
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.up = (pgm) => {
  pgm.sql(\`
    -- Write forward SQL migration statements here.
  \`);
};

/**
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.down = (pgm) => {
  pgm.sql(\`
    -- Write rollback SQL migration statements here.
  \`);
};
`;

  fs.writeFileSync(filePath, template, 'utf8');
  logger.info(`Created migration file: backend/migrations/${fileName}`);
}

try {
  createMigrationFile();
} catch (error) {
  logger.error(error.message);
  process.exit(1);
}
