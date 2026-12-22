/* eslint-disable camelcase */

exports.shorthands = undefined;

/**
 * Migration 016: Live Bus Tracking & Real-Time GPS Management Module.
 * Reuses existing trips and trip_locations tables while adding:
 * - trip_tracking_sessions
 * - vehicle_current_locations
 * - tracking_settings
 * - additional tracking columns & indexes on trip_locations
 *
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.up = (pgm) => {
  pgm.sql(`
    -- 1. trip_tracking_sessions
    CREATE TABLE IF NOT EXISTS trip_tracking_sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      trip_id UUID NOT NULL,
      driver_id UUID NOT NULL,
      vehicle_id UUID NOT NULL,
      tracking_status VARCHAR(25) NOT NULL DEFAULT 'NOT_STARTED',
      started_at TIMESTAMPTZ,
      paused_at TIMESTAMPTZ,
      resumed_at TIMESTAMPTZ,
      stopped_at TIMESTAMPTZ,
      last_location_at TIMESTAMPTZ,
      stale_notified_at TIMESTAMPTZ,
      interruption_count INTEGER NOT NULL DEFAULT 0,
      last_interruption_reason TEXT,
      total_updates_count INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT uq_trip_tracking_sessions_trip_id UNIQUE (trip_id),
      CONSTRAINT fk_tts_trip_id FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE RESTRICT,
      CONSTRAINT fk_tts_driver_id FOREIGN KEY (driver_id) REFERENCES driver_profiles(id) ON DELETE RESTRICT,
      CONSTRAINT fk_tts_vehicle_id FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE RESTRICT,
      CONSTRAINT chk_tts_status CHECK (
        tracking_status IN ('NOT_STARTED', 'ACTIVE', 'PAUSED', 'STALE', 'CONNECTION_LOST', 'COMPLETED')
      ),
      CONSTRAINT chk_tts_counts CHECK (interruption_count >= 0 AND total_updates_count >= 0)
    );

    CREATE INDEX IF NOT EXISTS idx_tts_driver_id ON trip_tracking_sessions (driver_id);
    CREATE INDEX IF NOT EXISTS idx_tts_vehicle_id ON trip_tracking_sessions (vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_tts_status ON trip_tracking_sessions (tracking_status);
    CREATE INDEX IF NOT EXISTS idx_tts_last_location ON trip_tracking_sessions (last_location_at DESC);

    DROP TRIGGER IF EXISTS trg_trip_tracking_sessions_set_updated_at ON trip_tracking_sessions;
    CREATE TRIGGER trg_trip_tracking_sessions_set_updated_at
      BEFORE UPDATE ON trip_tracking_sessions
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    -- 2. Extend existing trip_locations table instead of creating a duplicate updates table
    ALTER TABLE trip_locations
      ADD COLUMN IF NOT EXISTS vehicle_id UUID,
      ADD COLUMN IF NOT EXISTS driver_id UUID,
      ADD COLUMN IF NOT EXISTS tracking_session_id UUID,
      ADD COLUMN IF NOT EXISTS accuracy NUMERIC(8, 2),
      ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_trip_locations_vehicle_id') THEN
        ALTER TABLE trip_locations
          ADD CONSTRAINT fk_trip_locations_vehicle_id
          FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE RESTRICT;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_trip_locations_driver_id') THEN
        ALTER TABLE trip_locations
          ADD CONSTRAINT fk_trip_locations_driver_id
          FOREIGN KEY (driver_id) REFERENCES driver_profiles(id) ON DELETE RESTRICT;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_trip_locations_session_id') THEN
        ALTER TABLE trip_locations
          ADD CONSTRAINT fk_trip_locations_session_id
          FOREIGN KEY (tracking_session_id) REFERENCES trip_tracking_sessions(id) ON DELETE SET NULL;
      END IF;
    END $$;

    ALTER TABLE trip_locations DROP CONSTRAINT IF EXISTS chk_trip_locations_accuracy;
    ALTER TABLE trip_locations
      ADD CONSTRAINT chk_trip_locations_accuracy CHECK (accuracy IS NULL OR accuracy >= 0);

    CREATE INDEX IF NOT EXISTS idx_trip_locations_vehicle_id ON trip_locations (vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_trip_locations_driver_id ON trip_locations (driver_id);
    CREATE INDEX IF NOT EXISTS idx_trip_locations_received_at ON trip_locations (received_at DESC);

    -- 3. vehicle_current_locations (fast live-map lookup per active vehicle)
    CREATE TABLE IF NOT EXISTS vehicle_current_locations (
      vehicle_id UUID PRIMARY KEY,
      trip_id UUID,
      driver_id UUID,
      tracking_session_id UUID,
      latitude NUMERIC(9, 6) NOT NULL,
      longitude NUMERIC(9, 6) NOT NULL,
      accuracy NUMERIC(8, 2),
      speed NUMERIC(6, 2),
      heading NUMERIC(5, 2),
      device_timestamp TIMESTAMPTZ NOT NULL,
      received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      tracking_status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_vcl_vehicle_id FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE RESTRICT,
      CONSTRAINT fk_vcl_trip_id FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE SET NULL,
      CONSTRAINT fk_vcl_driver_id FOREIGN KEY (driver_id) REFERENCES driver_profiles(id) ON DELETE SET NULL,
      CONSTRAINT fk_vcl_session_id FOREIGN KEY (tracking_session_id) REFERENCES trip_tracking_sessions(id) ON DELETE SET NULL,
      CONSTRAINT chk_vcl_latitude CHECK (latitude >= -90 AND latitude <= 90),
      CONSTRAINT chk_vcl_longitude CHECK (longitude >= -180 AND longitude <= 180),
      CONSTRAINT chk_vcl_accuracy CHECK (accuracy IS NULL OR accuracy >= 0),
      CONSTRAINT chk_vcl_speed CHECK (speed IS NULL OR speed >= 0),
      CONSTRAINT chk_vcl_heading CHECK (heading IS NULL OR (heading >= 0 AND heading < 360)),
      CONSTRAINT chk_vcl_status CHECK (
        tracking_status IN ('NOT_STARTED', 'ACTIVE', 'PAUSED', 'STALE', 'CONNECTION_LOST', 'COMPLETED')
      )
    );

    CREATE INDEX IF NOT EXISTS idx_vcl_trip_id ON vehicle_current_locations (trip_id);
    CREATE INDEX IF NOT EXISTS idx_vcl_tracking_status ON vehicle_current_locations (tracking_status);
    CREATE INDEX IF NOT EXISTS idx_vcl_received_at ON vehicle_current_locations (received_at DESC);

    DROP TRIGGER IF EXISTS trg_vehicle_current_locations_set_updated_at ON vehicle_current_locations;
    CREATE TRIGGER trg_vehicle_current_locations_set_updated_at
      BEFORE UPDATE ON vehicle_current_locations
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    -- 4. tracking_settings (configurable admin thresholds & retention policy)
    CREATE TABLE IF NOT EXISTS tracking_settings (
      id SMALLINT PRIMARY KEY DEFAULT 1,
      update_interval_seconds INTEGER NOT NULL DEFAULT 8,
      stale_threshold_seconds INTEGER NOT NULL DEFAULT 60,
      retention_days INTEGER NOT NULL DEFAULT 30,
      min_distance_meters NUMERIC(6, 2) NOT NULL DEFAULT 10,
      max_accuracy_meters NUMERIC(8, 2) NOT NULL DEFAULT 150,
      allow_driver_pause BOOLEAN NOT NULL DEFAULT TRUE,
      eta_directions_cache_seconds INTEGER NOT NULL DEFAULT 45,
      updated_by UUID,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT chk_tracking_settings_singleton CHECK (id = 1),
      CONSTRAINT chk_tracking_settings_interval CHECK (update_interval_seconds BETWEEN 3 AND 120),
      CONSTRAINT chk_tracking_settings_stale CHECK (stale_threshold_seconds BETWEEN 15 AND 600),
      CONSTRAINT chk_tracking_settings_retention CHECK (retention_days BETWEEN 1 AND 365),
      CONSTRAINT chk_tracking_settings_min_dist CHECK (min_distance_meters >= 0),
      CONSTRAINT chk_tracking_settings_max_acc CHECK (max_accuracy_meters > 0),
      CONSTRAINT chk_tracking_settings_eta_cache CHECK (eta_directions_cache_seconds BETWEEN 10 AND 300),
      CONSTRAINT fk_tracking_settings_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
    );

    INSERT INTO tracking_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

    DROP TRIGGER IF EXISTS trg_tracking_settings_set_updated_at ON tracking_settings;
    CREATE TRIGGER trg_tracking_settings_set_updated_at
      BEFORE UPDATE ON tracking_settings
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();
  `);
};

/**
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER IF EXISTS trg_tracking_settings_set_updated_at ON tracking_settings;
    DROP TABLE IF EXISTS tracking_settings;

    DROP TRIGGER IF EXISTS trg_vehicle_current_locations_set_updated_at ON vehicle_current_locations;
    DROP TABLE IF EXISTS vehicle_current_locations;

    DROP INDEX IF EXISTS idx_trip_locations_received_at;
    DROP INDEX IF EXISTS idx_trip_locations_driver_id;
    DROP INDEX IF EXISTS idx_trip_locations_vehicle_id;
    ALTER TABLE trip_locations DROP CONSTRAINT IF EXISTS chk_trip_locations_accuracy;
    ALTER TABLE trip_locations DROP CONSTRAINT IF EXISTS fk_trip_locations_session_id;
    ALTER TABLE trip_locations DROP CONSTRAINT IF EXISTS fk_trip_locations_driver_id;
    ALTER TABLE trip_locations DROP CONSTRAINT IF EXISTS fk_trip_locations_vehicle_id;
    ALTER TABLE trip_locations
      DROP COLUMN IF EXISTS received_at,
      DROP COLUMN IF EXISTS accuracy,
      DROP COLUMN IF EXISTS tracking_session_id,
      DROP COLUMN IF EXISTS driver_id,
      DROP COLUMN IF EXISTS vehicle_id;

    DROP TRIGGER IF EXISTS trg_trip_tracking_sessions_set_updated_at ON trip_tracking_sessions;
    DROP TABLE IF EXISTS trip_tracking_sessions;
  `);
};
