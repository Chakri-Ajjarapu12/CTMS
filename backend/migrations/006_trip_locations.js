/* eslint-disable camelcase */

exports.shorthands = undefined;

/**
 * Migration 006: Create append-only high-volume trip_locations table for GPS tracking.
 *
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.up = (pgm) => {
  pgm.sql(`
    -- TABLE 12: trip_locations
    CREATE TABLE IF NOT EXISTS trip_locations (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      trip_id UUID NOT NULL,
      latitude NUMERIC(9, 6) NOT NULL,
      longitude NUMERIC(9, 6) NOT NULL,
      speed NUMERIC(6, 2),
      heading NUMERIC(5, 2),
      recorded_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_trip_locations_trip_id FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE RESTRICT,
      CONSTRAINT chk_trip_locations_latitude CHECK (latitude >= -90 AND latitude <= 90),
      CONSTRAINT chk_trip_locations_longitude CHECK (longitude >= -180 AND longitude <= 180),
      CONSTRAINT chk_trip_locations_speed CHECK (speed IS NULL OR speed >= 0),
      CONSTRAINT chk_trip_locations_heading CHECK (heading IS NULL OR (heading >= 0 AND heading < 360))
    );

    CREATE INDEX IF NOT EXISTS idx_trip_locations_trip_id ON trip_locations (trip_id);
    CREATE INDEX IF NOT EXISTS idx_trip_locations_recorded_at ON trip_locations (recorded_at DESC);
    -- Composite descending index for efficient latest-location lookups per trip.
    CREATE INDEX IF NOT EXISTS idx_trip_locations_trip_latest
      ON trip_locations (trip_id, recorded_at DESC, id DESC);
  `);
};

/**
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE IF EXISTS trip_locations;
  `);
};
