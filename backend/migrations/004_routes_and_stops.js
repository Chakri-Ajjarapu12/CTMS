/* eslint-disable camelcase */

exports.shorthands = undefined;

/**
 * Migration 004: Create routes, stops, and route_stops tables.
 *
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.up = (pgm) => {
  pgm.sql(`
    -- TABLE 7: routes
    CREATE TABLE IF NOT EXISTS routes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      route_name VARCHAR(150) NOT NULL,
      route_code VARCHAR(40) NOT NULL,
      starting_point VARCHAR(150) NOT NULL,
      destination VARCHAR(150) NOT NULL,
      distance_km NUMERIC(7, 2),
      estimated_duration_minutes INTEGER,
      description TEXT,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT uq_routes_route_code UNIQUE (route_code),
      CONSTRAINT chk_routes_code_nonempty CHECK (BTRIM(route_code) <> ''),
      CONSTRAINT chk_routes_name_nonempty CHECK (BTRIM(route_name) <> ''),
      CONSTRAINT chk_routes_distance_km CHECK (distance_km IS NULL OR distance_km >= 0),
      CONSTRAINT chk_routes_duration CHECK (
        estimated_duration_minutes IS NULL OR estimated_duration_minutes > 0
      )
    );

    CREATE INDEX IF NOT EXISTS idx_routes_is_active ON routes (is_active);
    CREATE INDEX IF NOT EXISTS idx_routes_route_name ON routes (route_name);

    DROP TRIGGER IF EXISTS trg_routes_set_updated_at ON routes;
    CREATE TRIGGER trg_routes_set_updated_at
      BEFORE UPDATE ON routes
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    -- TABLE 8: stops
    CREATE TABLE IF NOT EXISTS stops (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      stop_name VARCHAR(150) NOT NULL,
      address TEXT,
      latitude NUMERIC(9, 6) NOT NULL,
      longitude NUMERIC(9, 6) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT chk_stops_name_nonempty CHECK (BTRIM(stop_name) <> ''),
      CONSTRAINT chk_stops_latitude CHECK (latitude >= -90 AND latitude <= 90),
      CONSTRAINT chk_stops_longitude CHECK (longitude >= -180 AND longitude <= 180)
    );

    CREATE INDEX IF NOT EXISTS idx_stops_stop_name ON stops (stop_name);
    CREATE INDEX IF NOT EXISTS idx_stops_coordinates ON stops (latitude, longitude);

    DROP TRIGGER IF EXISTS trg_stops_set_updated_at ON stops;
    CREATE TRIGGER trg_stops_set_updated_at
      BEFORE UPDATE ON stops
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    -- TABLE 9: route_stops
    CREATE TABLE IF NOT EXISTS route_stops (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      route_id UUID NOT NULL,
      stop_id UUID NOT NULL,
      stop_sequence INTEGER NOT NULL,
      distance_from_start_km NUMERIC(7, 2) NOT NULL DEFAULT 0,
      estimated_arrival_offset_minutes INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_route_stops_route_id FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE RESTRICT,
      CONSTRAINT fk_route_stops_stop_id FOREIGN KEY (stop_id) REFERENCES stops(id) ON DELETE RESTRICT,
      CONSTRAINT uq_route_stops_route_sequence UNIQUE (route_id, stop_sequence),
      CONSTRAINT uq_route_stops_route_stop UNIQUE (route_id, stop_id),
      CONSTRAINT chk_route_stops_sequence CHECK (stop_sequence > 0),
      CONSTRAINT chk_route_stops_distance CHECK (distance_from_start_km >= 0),
      CONSTRAINT chk_route_stops_offset CHECK (estimated_arrival_offset_minutes >= 0)
    );

    CREATE INDEX IF NOT EXISTS idx_route_stops_route_id ON route_stops (route_id);
    CREATE INDEX IF NOT EXISTS idx_route_stops_stop_id ON route_stops (stop_id);
  `);
};

/**
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE IF EXISTS route_stops;

    DROP TRIGGER IF EXISTS trg_stops_set_updated_at ON stops;
    DROP TABLE IF EXISTS stops;

    DROP TRIGGER IF EXISTS trg_routes_set_updated_at ON routes;
    DROP TABLE IF EXISTS routes;
  `);
};
