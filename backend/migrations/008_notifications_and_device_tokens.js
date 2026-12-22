/* eslint-disable camelcase */

exports.shorthands = undefined;

/**
 * Migration 008: Create notifications and device_tokens tables.
 *
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.up = (pgm) => {
  pgm.sql(`
    -- TABLE 15: notifications
    CREATE TABLE IF NOT EXISTS notifications (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      title VARCHAR(200) NOT NULL,
      message TEXT NOT NULL,
      notification_type VARCHAR(40) NOT NULL,
      reference_type VARCHAR(50),
      reference_id UUID,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_notifications_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT chk_notifications_title_nonempty CHECK (BTRIM(title) <> ''),
      CONSTRAINT chk_notifications_message_nonempty CHECK (BTRIM(message) <> ''),
      CONSTRAINT chk_notifications_type CHECK (
        notification_type IN (
          'BUS_DELAY',
          'SCHEDULE_CHANGE',
          'TRIP_UPDATE',
          'BOOKING_UPDATE',
          'SYSTEM_ALERT',
          'GENERAL'
        )
      )
    );

    CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications (user_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications (is_read);
    CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON notifications (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_unread_created
      ON notifications (user_id, is_read, created_at DESC);

    -- TABLE 16: device_tokens
    CREATE TABLE IF NOT EXISTS device_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      device_token TEXT NOT NULL,
      platform VARCHAR(20) NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_device_tokens_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT chk_device_tokens_token_nonempty CHECK (BTRIM(device_token) <> ''),
      CONSTRAINT chk_device_tokens_platform CHECK (platform IN ('ANDROID', 'IOS', 'WEB'))
    );

    -- Prevent duplicate active registrations of the same FCM device token.
    CREATE UNIQUE INDEX IF NOT EXISTS uq_device_tokens_active_token
      ON device_tokens (device_token)
      WHERE (is_active = TRUE);

    CREATE INDEX IF NOT EXISTS idx_device_tokens_user_id ON device_tokens (user_id);
    CREATE INDEX IF NOT EXISTS idx_device_tokens_platform ON device_tokens (platform);
    CREATE INDEX IF NOT EXISTS idx_device_tokens_is_active ON device_tokens (is_active);

    DROP TRIGGER IF EXISTS trg_device_tokens_set_updated_at ON device_tokens;
    CREATE TRIGGER trg_device_tokens_set_updated_at
      BEFORE UPDATE ON device_tokens
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();
  `);
};

/**
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER IF EXISTS trg_device_tokens_set_updated_at ON device_tokens;
    DROP TABLE IF EXISTS device_tokens;

    DROP TABLE IF EXISTS notifications;
  `);
};
