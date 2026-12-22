/* eslint-disable camelcase */

exports.shorthands = undefined;

/**
 * Migration 010: Create authentication token tables for refresh token rotation,
 * password resets, and email verification. All tokens are stored strictly as hashes.
 *
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.up = (pgm) => {
  pgm.sql(`
    -- TABLE 18: refresh_tokens
    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      family_id UUID NOT NULL,
      token_hash TEXT NOT NULL,
      remember_me BOOLEAN NOT NULL DEFAULT FALSE,
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ,
      replaced_by_token_id UUID,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_refresh_tokens_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT fk_refresh_tokens_replaced_by FOREIGN KEY (replaced_by_token_id) REFERENCES refresh_tokens(id) ON DELETE SET NULL,
      CONSTRAINT uq_refresh_tokens_token_hash UNIQUE (token_hash),
      CONSTRAINT chk_refresh_tokens_hash_nonempty CHECK (BTRIM(token_hash) <> ''),
      CONSTRAINT chk_refresh_tokens_expiry CHECK (expires_at > created_at)
    );

    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens (user_id);
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family_id ON refresh_tokens (family_id);
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at ON refresh_tokens (expires_at);
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_active_user
      ON refresh_tokens (user_id)
      WHERE (revoked_at IS NULL);

    -- TABLE 19: password_reset_tokens
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      token_hash TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_password_reset_tokens_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT uq_password_reset_tokens_token_hash UNIQUE (token_hash),
      CONSTRAINT chk_password_reset_tokens_hash_nonempty CHECK (BTRIM(token_hash) <> ''),
      CONSTRAINT chk_password_reset_tokens_expiry CHECK (expires_at > created_at)
    );

    CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user_id ON password_reset_tokens (user_id);
    CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires_at ON password_reset_tokens (expires_at);

    -- TABLE 20: email_verification_tokens
    CREATE TABLE IF NOT EXISTS email_verification_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      token_hash TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_email_verification_tokens_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT uq_email_verification_tokens_token_hash UNIQUE (token_hash),
      CONSTRAINT chk_email_verification_tokens_hash_nonempty CHECK (BTRIM(token_hash) <> ''),
      CONSTRAINT chk_email_verification_tokens_expiry CHECK (expires_at > created_at)
    );

    CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_user_id ON email_verification_tokens (user_id);
    CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_expires_at ON email_verification_tokens (expires_at);
  `);
};

/**
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE IF EXISTS email_verification_tokens;
    DROP TABLE IF EXISTS password_reset_tokens;
    DROP TABLE IF EXISTS refresh_tokens;
  `);
};
