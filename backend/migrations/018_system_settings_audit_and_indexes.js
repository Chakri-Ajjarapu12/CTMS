/* eslint-disable camelcase */

exports.shorthands = undefined;

/**
 * Migration 018: Final Production Hardening, System Settings, User Status,
 * Backup Metadata, Audit Enhancements, and Performance Indexes.
 *
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.up = (pgm) => {
  pgm.sql(`
    -- 1. Extend users for full admin account administration & login auditing
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS account_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
      ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS suspension_reason TEXT;

    UPDATE users
      SET account_status = CASE WHEN is_active THEN 'ACTIVE' ELSE 'DEACTIVATED' END
      WHERE account_status IS NULL OR (NOT is_active AND account_status = 'ACTIVE');

    ALTER TABLE users DROP CONSTRAINT IF EXISTS chk_users_account_status;
    ALTER TABLE users
      ADD CONSTRAINT chk_users_account_status CHECK (
        account_status IN ('ACTIVE', 'SUSPENDED', 'DEACTIVATED')
      );

    -- 2. Extend audit_logs with correlation_id & structured metadata
    ALTER TABLE audit_logs
      ADD COLUMN IF NOT EXISTS correlation_id VARCHAR(64),
      ADD COLUMN IF NOT EXISTS metadata JSONB;

    -- 3. system_settings (singleton non-secret institutional & operational settings)
    CREATE TABLE IF NOT EXISTS system_settings (
      id SMALLINT PRIMARY KEY DEFAULT 1,
      college_name VARCHAR(200) NOT NULL DEFAULT 'Aditya Institute of Technology and Management (AITAM)',
      institution_email VARCHAR(255) NOT NULL DEFAULT 'transport@aitam.edu.in',
      institution_phone VARCHAR(30) NOT NULL DEFAULT '+91-0000-000000',
      institution_address TEXT NOT NULL DEFAULT 'Tekkali, Srikakulam, Andhra Pradesh',
      default_timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
      academic_year VARCHAR(30) NOT NULL DEFAULT '2026-27',
      transport_applications_open BOOLEAN NOT NULL DEFAULT TRUE,
      pass_validity_days INTEGER NOT NULL DEFAULT 180,
      driver_license_warning_days INTEGER NOT NULL DEFAULT 30,
      vehicle_insurance_warning_days INTEGER NOT NULL DEFAULT 30,
      default_trip_buffer_minutes INTEGER NOT NULL DEFAULT 15,
      max_allowed_passenger_capacity INTEGER NOT NULL DEFAULT 65,
      attendance_grace_minutes INTEGER NOT NULL DEFAULT 10,
      maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
      maintenance_message TEXT NOT NULL DEFAULT 'CTMS is undergoing scheduled maintenance. Please check back shortly.',
      updated_by UUID,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT chk_system_settings_singleton CHECK (id = 1),
      CONSTRAINT chk_system_settings_pass_days CHECK (pass_validity_days BETWEEN 1 AND 730),
      CONSTRAINT chk_system_settings_drv_warn CHECK (driver_license_warning_days BETWEEN 1 AND 365),
      CONSTRAINT chk_system_settings_veh_warn CHECK (vehicle_insurance_warning_days BETWEEN 1 AND 365),
      CONSTRAINT chk_system_settings_buffer CHECK (default_trip_buffer_minutes BETWEEN 0 AND 120),
      CONSTRAINT chk_system_settings_max_cap CHECK (max_allowed_passenger_capacity BETWEEN 1 AND 200),
      CONSTRAINT chk_system_settings_att_grace CHECK (attendance_grace_minutes BETWEEN 0 AND 60),
      CONSTRAINT fk_system_settings_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
    );

    INSERT INTO system_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

    DROP TRIGGER IF EXISTS trg_system_settings_set_updated_at ON system_settings;
    CREATE TRIGGER trg_system_settings_set_updated_at
      BEFORE UPDATE ON system_settings
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    -- 4. backup_records (metadata-only backup & recovery verification log)
    CREATE TABLE IF NOT EXISTS backup_records (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      backup_label VARCHAR(120) NOT NULL,
      backup_type VARCHAR(30) NOT NULL DEFAULT 'MANUAL',
      storage_location VARCHAR(255) NOT NULL,
      encrypted BOOLEAN NOT NULL DEFAULT TRUE,
      status VARCHAR(20) NOT NULL DEFAULT 'RECORDED',
      size_bytes BIGINT,
      retention_days INTEGER NOT NULL DEFAULT 30,
      checksum_sha256 VARCHAR(128),
      notes TEXT,
      recorded_by UUID,
      verified_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT chk_backup_records_type CHECK (backup_type IN ('MANUAL', 'SCHEDULED', 'PRE_MIGRATION')),
      CONSTRAINT chk_backup_records_status CHECK (status IN ('RECORDED', 'VERIFIED', 'FAILED')),
      CONSTRAINT chk_backup_records_size CHECK (size_bytes IS NULL OR size_bytes >= 0),
      CONSTRAINT chk_backup_records_retention CHECK (retention_days BETWEEN 1 AND 3650),
      CONSTRAINT fk_backup_records_user FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_backup_records_created ON backup_records (created_at DESC);

    -- 5. Targeted performance indexes for analytics, reporting, and lookups
    CREATE INDEX IF NOT EXISTS idx_users_account_status ON users (account_status);
    CREATE INDEX IF NOT EXISTS idx_users_last_login_at ON users (last_login_at DESC);
    CREATE INDEX IF NOT EXISTS idx_trips_schedule_date ON trips (schedule_id, trip_date);
    CREATE INDEX IF NOT EXISTS idx_trip_attendance_created_status ON trip_attendance (created_at DESC, attendance_status);
    CREATE INDEX IF NOT EXISTS idx_transport_apps_submitted_at ON transport_applications (submitted_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created ON audit_logs (action, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_correlation_id ON audit_logs (correlation_id) WHERE correlation_id IS NOT NULL;
  `);
};

/**
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.down = (pgm) => {
  pgm.sql(`
    DROP INDEX IF EXISTS idx_audit_logs_correlation_id;
    DROP INDEX IF EXISTS idx_audit_logs_action_created;
    DROP INDEX IF EXISTS idx_transport_apps_submitted_at;
    DROP INDEX IF EXISTS idx_trip_attendance_created_status;
    DROP INDEX IF EXISTS idx_trips_schedule_date;
    DROP INDEX IF EXISTS idx_users_last_login_at;
    DROP INDEX IF EXISTS idx_users_account_status;

    DROP TABLE IF EXISTS backup_records;

    DROP TRIGGER IF EXISTS trg_system_settings_set_updated_at ON system_settings;
    DROP TABLE IF EXISTS system_settings;

    ALTER TABLE audit_logs
      DROP COLUMN IF EXISTS metadata,
      DROP COLUMN IF EXISTS correlation_id;

    ALTER TABLE users DROP CONSTRAINT IF EXISTS chk_users_account_status;
    ALTER TABLE users
      DROP COLUMN IF EXISTS suspension_reason,
      DROP COLUMN IF EXISTS suspended_at,
      DROP COLUMN IF EXISTS last_login_at,
      DROP COLUMN IF EXISTS account_status;
  `);
};
