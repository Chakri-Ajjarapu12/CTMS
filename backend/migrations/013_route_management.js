/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE routes
      ADD COLUMN IF NOT EXISTS route_type VARCHAR(20) NOT NULL DEFAULT 'REGULAR',
      ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
      ADD COLUMN IF NOT EXISTS route_geometry TEXT,
      ADD COLUMN IF NOT EXISTS created_by UUID;

    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname='fk_routes_created_by'
      ) THEN
        ALTER TABLE routes ADD CONSTRAINT fk_routes_created_by
          FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT;
      END IF;
    END $$;

    ALTER TABLE routes DROP CONSTRAINT IF EXISTS chk_routes_route_type;
    ALTER TABLE routes DROP CONSTRAINT IF EXISTS chk_routes_status;
    ALTER TABLE routes
      ADD CONSTRAINT chk_routes_route_type CHECK (
        route_type IN ('REGULAR','EXPRESS','SPECIAL','EVENT','OTHER')
      ),
      ADD CONSTRAINT chk_routes_status CHECK (
        status IN ('ACTIVE','INACTIVE','ARCHIVED')
      );

    CREATE INDEX IF NOT EXISTS idx_routes_status ON routes(status);
    CREATE INDEX IF NOT EXISTS idx_routes_route_type ON routes(route_type);
    CREATE INDEX IF NOT EXISTS idx_routes_route_code_lower ON routes(LOWER(route_code));

    ALTER TABLE stops
      ADD COLUMN IF NOT EXISTS stop_code VARCHAR(40),
      ADD COLUMN IF NOT EXISTS notes TEXT,
      ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

    ALTER TABLE stops DROP CONSTRAINT IF EXISTS uq_stops_stop_code;
    ALTER TABLE stops ADD CONSTRAINT uq_stops_stop_code UNIQUE (stop_code);
    CREATE INDEX IF NOT EXISTS idx_stops_stop_code ON stops(stop_code);
    CREATE INDEX IF NOT EXISTS idx_stops_is_active ON stops(is_active);

    DROP TRIGGER IF EXISTS trg_stops_set_updated_at ON stops;
    CREATE TRIGGER trg_stops_set_updated_at
      BEFORE UPDATE ON stops FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    ALTER TABLE route_stops
      ADD COLUMN IF NOT EXISTS pickup_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS dropoff_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS notes TEXT,
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

    DROP TRIGGER IF EXISTS trg_route_stops_set_updated_at ON route_stops;
    CREATE TRIGGER trg_route_stops_set_updated_at
      BEFORE UPDATE ON route_stops FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    CREATE INDEX IF NOT EXISTS idx_route_stops_sequence
      ON route_stops(route_id, stop_sequence);
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP INDEX IF EXISTS idx_route_stops_sequence;
    DROP TRIGGER IF EXISTS trg_route_stops_set_updated_at ON route_stops;
    ALTER TABLE route_stops
      DROP COLUMN IF EXISTS updated_at,
      DROP COLUMN IF EXISTS notes,
      DROP COLUMN IF EXISTS is_active,
      DROP COLUMN IF EXISTS dropoff_enabled,
      DROP COLUMN IF EXISTS pickup_enabled;

    DROP TRIGGER IF EXISTS trg_stops_set_updated_at ON stops;
    DROP INDEX IF EXISTS idx_stops_is_active;
    DROP INDEX IF EXISTS idx_stops_stop_code;
    ALTER TABLE stops DROP CONSTRAINT IF EXISTS uq_stops_stop_code;
    ALTER TABLE stops
      DROP COLUMN IF EXISTS updated_at,
      DROP COLUMN IF EXISTS is_active,
      DROP COLUMN IF EXISTS notes,
      DROP COLUMN IF EXISTS stop_code;

    DROP INDEX IF EXISTS idx_routes_route_code_lower;
    DROP INDEX IF EXISTS idx_routes_route_type;
    DROP INDEX IF EXISTS idx_routes_status;
    ALTER TABLE routes DROP CONSTRAINT IF EXISTS chk_routes_status;
    ALTER TABLE routes DROP CONSTRAINT IF EXISTS chk_routes_route_type;
    ALTER TABLE routes DROP CONSTRAINT IF EXISTS fk_routes_created_by;
    ALTER TABLE routes
      DROP COLUMN IF EXISTS created_by,
      DROP COLUMN IF EXISTS route_geometry,
      DROP COLUMN IF EXISTS status,
      DROP COLUMN IF EXISTS route_type;
  `);
};
