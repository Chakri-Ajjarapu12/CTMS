const bcrypt = require('bcrypt');
const env = require('../config/env');

// Constant dummy hash used to keep timing comparable when login email is not found.
const DUMMY_PASSWORD_HASH =
  '$2b$12$CwTycUXWue0Thq9StjUM0uJ8l4G8q8v5K8bL1Q5vF8G8q8v5K8bL.';

/**
 * Hashes a plaintext password using bcrypt with the configured salt rounds.
 */
async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, env.auth.bcryptSaltRounds);
}

/**
 * Verifies a plaintext password against a stored bcrypt hash.
 */
async function verifyPassword(plainPassword, passwordHash) {
  const hashToCheck = passwordHash || DUMMY_PASSWORD_HASH;
  const matches = await bcrypt.compare(plainPassword, hashToCheck);
  return Boolean(passwordHash) && matches;
}

module.exports = {
  hashPassword,
  verifyPassword,
};
