/* eslint-disable camelcase */

exports.shorthands = undefined;

/**
 * Migration 003: Create vehicles table.
 *
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.up = (pgm) => {
  pgm.sql(`
    -- TABLE 6: vehicles
    CREATE TABLE IF NOT EXISTS vehicles (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      registration_number VARCHAR(30) NOT NULL,
      vehicle_name VARCHAR(100) NOT NULL,
      vehicle_type VARCHAR(20) NOT NULL,
      seating_capacity INTEGER NOT NULL,
      model VARCHAR(80),
      manufacturer VARCHAR(80),
      fuel_type VARCHAR(30),
      status VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
      insurance_expiry_date DATE,
      last_service_date DATE,
      next_service_date DATE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT uq_vehicles_registration_number UNIQUE (registration_number),
      CONSTRAINT chk_vehicles_reg_nonempty CHECK (BTRIM(registration_number) <> ''),
      CONSTRAINT chk_vehicles_name_nonempty CHECK (BTRIM(vehicle_name) <> ''),
      CONSTRAINT chk_vehicles_vehicle_type CHECK (
        vehicle_type IN ('BUS', 'MINI_BUS', 'CAR', 'VAN', 'OTHER')
      ),
      CONSTRAINT chk_vehicles_seating_capacity CHECK (seating_capacity > 0),
      CONSTRAINT chk_vehicles_fuel_type CHECK (
        fuel_type IS NULL OR fuel_type IN ('DIESEL', 'PETROL', 'CNG', 'ELECTRIC', 'HYBRID', 'OTHER')
      ),
      CONSTRAINT chk_vehicles_status CHECK (
        status IN ('AVAILABLE', 'ON_TRIP', 'MAINTENANCE', 'INACTIVE')
      ),
      CONSTRAINT chk_vehicles_service_dates CHECK (
        next_service_date IS NULL OR last_service_date IS NULL OR next_service_date >= last_service_date
      )
    );

    CREATE INDEX IF NOT EXISTS idx_vehicles_registration_number ON vehicles (registration_number);
    CREATE INDEX IF NOT EXISTS idx_vehicles_vehicle_type ON vehicles (vehicle_type);
    CREATE INDEX IF NOT EXISTS idx_vehicles_status ON vehicles (status);
    CREATE INDEX IF NOT EXISTS idx_vehicles_insurance_expiry ON vehicles (insurance_expiry_date);

    DROP TRIGGER IF EXISTS trg_vehicles_set_updated_at ON vehicles;
    CREATE TRIGGER trg_vehicles_set_updated_at
      BEFORE UPDATE ON vehicles
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();
  `);
};

/**
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER IF EXISTS trg_vehicles_set_updated_at ON vehicles;
    DROP TABLE IF EXISTS vehicles;
  `);
};
