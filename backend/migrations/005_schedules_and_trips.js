/* eslint-disable camelcase */

exports.shorthands = undefined;

/**
 * Migration 005: Create schedules and trips tables.
 *
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.up = (pgm) => {
  pgm.sql(`
    -- TABLE 10: schedules
    CREATE TABLE IF NOT EXISTS schedules (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      schedule_name VARCHAR(150) NOT NULL,
      route_id UUID NOT NULL,
      vehicle_id UUID NOT NULL,
      driver_id UUID NOT NULL,
      departure_time TIME NOT NULL,
      estimated_arrival_time TIME NOT NULL,
      operating_days TEXT[] NOT NULL,
      effective_from DATE NOT NULL,
      effective_until DATE,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_schedules_route_id FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE RESTRICT,
      CONSTRAINT fk_schedules_vehicle_id FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE RESTRICT,
      CONSTRAINT fk_schedules_driver_id FOREIGN KEY (driver_id) REFERENCES driver_profiles(id) ON DELETE RESTRICT,
      CONSTRAINT chk_schedules_name_nonempty CHECK (BTRIM(schedule_name) <> ''),
      CONSTRAINT chk_schedules_times CHECK (estimated_arrival_time > departure_time),
      CONSTRAINT chk_schedules_operating_days CHECK (
        COALESCE(array_length(operating_days, 1), 0) >= 1
        AND array_position(operating_days, NULL) IS NULL
        AND operating_days <@ ARRAY['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']::TEXT[]
      ),
      CONSTRAINT chk_schedules_effective_dates CHECK (
        effective_until IS NULL OR effective_until >= effective_from
      )
    );

    CREATE INDEX IF NOT EXISTS idx_schedules_route_id ON schedules (route_id);
    CREATE INDEX IF NOT EXISTS idx_schedules_vehicle_id ON schedules (vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_schedules_driver_id ON schedules (driver_id);
    CREATE INDEX IF NOT EXISTS idx_schedules_is_active ON schedules (is_active);
    CREATE INDEX IF NOT EXISTS idx_schedules_operating_days ON schedules USING GIN (operating_days);

    DROP TRIGGER IF EXISTS trg_schedules_set_updated_at ON schedules;
    CREATE TRIGGER trg_schedules_set_updated_at
      BEFORE UPDATE ON schedules
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    -- TABLE 11: trips
    CREATE TABLE IF NOT EXISTS trips (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      schedule_id UUID,
      route_id UUID NOT NULL,
      vehicle_id UUID NOT NULL,
      driver_id UUID NOT NULL,
      trip_date DATE NOT NULL,
      scheduled_start_time TIME,
      scheduled_end_time TIME,
      actual_start_time TIMESTAMPTZ,
      actual_end_time TIMESTAMPTZ,
      trip_status VARCHAR(20) NOT NULL DEFAULT 'SCHEDULED',
      delay_minutes INTEGER NOT NULL DEFAULT 0,
      delay_reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_trips_schedule_id FOREIGN KEY (schedule_id) REFERENCES schedules(id) ON DELETE RESTRICT,
      CONSTRAINT fk_trips_route_id FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE RESTRICT,
      CONSTRAINT fk_trips_vehicle_id FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE RESTRICT,
      CONSTRAINT fk_trips_driver_id FOREIGN KEY (driver_id) REFERENCES driver_profiles(id) ON DELETE RESTRICT,
      CONSTRAINT chk_trips_status CHECK (
        trip_status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'DELAYED', 'CANCELLED')
      ),
      CONSTRAINT chk_trips_delay_minutes CHECK (delay_minutes >= 0),
      CONSTRAINT chk_trips_scheduled_times CHECK (
        scheduled_end_time IS NULL OR scheduled_start_time IS NULL OR scheduled_end_time > scheduled_start_time
      ),
      CONSTRAINT chk_trips_actual_times CHECK (
        actual_end_time IS NULL OR actual_start_time IS NULL OR actual_end_time >= actual_start_time
      )
    );

    CREATE INDEX IF NOT EXISTS idx_trips_trip_date ON trips (trip_date);
    CREATE INDEX IF NOT EXISTS idx_trips_vehicle_id ON trips (vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_trips_driver_id ON trips (driver_id);
    CREATE INDEX IF NOT EXISTS idx_trips_trip_status ON trips (trip_status);
    CREATE INDEX IF NOT EXISTS idx_trips_route_id ON trips (route_id);
    CREATE INDEX IF NOT EXISTS idx_trips_schedule_id ON trips (schedule_id);
    CREATE INDEX IF NOT EXISTS idx_trips_date_status ON trips (trip_date, trip_status);

    DROP TRIGGER IF EXISTS trg_trips_set_updated_at ON trips;
    CREATE TRIGGER trg_trips_set_updated_at
      BEFORE UPDATE ON trips
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();
  `);
};

/**
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER IF EXISTS trg_trips_set_updated_at ON trips;
    DROP TABLE IF EXISTS trips;

    DROP TRIGGER IF EXISTS trg_schedules_set_updated_at ON schedules;
    DROP TABLE IF EXISTS schedules;
  `);
};
