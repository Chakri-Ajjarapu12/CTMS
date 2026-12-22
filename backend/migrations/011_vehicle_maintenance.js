/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS description TEXT;

    CREATE TABLE IF NOT EXISTS vehicle_maintenance (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      vehicle_id UUID NOT NULL,
      maintenance_type VARCHAR(20) NOT NULL,
      description TEXT,
      service_date DATE NOT NULL,
      next_service_date DATE,
      cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
      service_provider VARCHAR(150),
      remarks TEXT,
      created_by UUID NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_vehicle_maintenance_vehicle_id
        FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE RESTRICT,
      CONSTRAINT fk_vehicle_maintenance_created_by
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT chk_vehicle_maintenance_type CHECK (
        maintenance_type IN ('SERVICE', 'REPAIR', 'INSPECTION')
      ),
      CONSTRAINT chk_vehicle_maintenance_cost CHECK (cost >= 0),
      CONSTRAINT chk_vehicle_maintenance_dates CHECK (
        next_service_date IS NULL OR next_service_date >= service_date
      )
    );

    CREATE INDEX IF NOT EXISTS idx_vehicle_maintenance_vehicle_id
      ON vehicle_maintenance (vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_vehicle_maintenance_service_date
      ON vehicle_maintenance (service_date);

    DROP TRIGGER IF EXISTS trg_vehicle_maintenance_set_updated_at ON vehicle_maintenance;
    CREATE TRIGGER trg_vehicle_maintenance_set_updated_at
      BEFORE UPDATE ON vehicle_maintenance
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER IF EXISTS trg_vehicle_maintenance_set_updated_at ON vehicle_maintenance;
    DROP TABLE IF EXISTS vehicle_maintenance;
    ALTER TABLE vehicles DROP COLUMN IF EXISTS description;
  `);
};
