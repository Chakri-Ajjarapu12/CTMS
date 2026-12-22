/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.sql(`
    UPDATE driver_profiles
      SET employment_status = 'INACTIVE'
      WHERE employment_status = 'TERMINATED';

    ALTER TABLE driver_profiles
      ADD COLUMN IF NOT EXISTS employee_id VARCHAR(50),
      ADD COLUMN IF NOT EXISTS department VARCHAR(100),
      ADD COLUMN IF NOT EXISTS joining_date DATE,
      ADD COLUMN IF NOT EXISTS license_verification_status VARCHAR(30) NOT NULL DEFAULT 'PENDING_VERIFICATION',
      ADD COLUMN IF NOT EXISTS address TEXT,
      ADD COLUMN IF NOT EXISTS emergency_contact_name VARCHAR(150),
      ADD COLUMN IF NOT EXISTS emergency_contact_phone VARCHAR(20),
      ADD COLUMN IF NOT EXISTS remarks TEXT;

    ALTER TABLE driver_profiles DROP CONSTRAINT IF EXISTS uq_driver_profiles_employee_id;
    ALTER TABLE driver_profiles DROP CONSTRAINT IF EXISTS chk_driver_profiles_employee_id;
    ALTER TABLE driver_profiles DROP CONSTRAINT IF EXISTS chk_driver_profiles_license_verification_status;
    ALTER TABLE driver_profiles DROP CONSTRAINT IF EXISTS chk_driver_profiles_employment_status;

    ALTER TABLE driver_profiles
      ADD CONSTRAINT uq_driver_profiles_employee_id UNIQUE (employee_id),
      ADD CONSTRAINT chk_driver_profiles_employee_id CHECK (
        employee_id IS NULL OR BTRIM(employee_id) <> ''
      ),
      ADD CONSTRAINT chk_driver_profiles_license_verification_status CHECK (
        license_verification_status IN (
          'VALID', 'EXPIRING_SOON', 'EXPIRED', 'PENDING_VERIFICATION', 'VERIFIED'
        )
      ),
      ADD CONSTRAINT chk_driver_profiles_employment_status CHECK (
        employment_status IN ('ACTIVE', 'INACTIVE', 'SUSPENDED', 'ON_LEAVE')
      );

    CREATE UNIQUE INDEX IF NOT EXISTS uq_driver_profiles_employee_id_lower
      ON driver_profiles (LOWER(employee_id))
      WHERE employee_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_driver_profiles_department ON driver_profiles (department);
    CREATE INDEX IF NOT EXISTS idx_driver_profiles_license_verification
      ON driver_profiles (license_verification_status);

    CREATE TABLE IF NOT EXISTS driver_availability (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      driver_id UUID NOT NULL,
      available_from TIMESTAMPTZ NOT NULL,
      available_until TIMESTAMPTZ NOT NULL,
      availability_status VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
      reason TEXT,
      created_by UUID NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_driver_availability_driver_id
        FOREIGN KEY (driver_id) REFERENCES driver_profiles(id) ON DELETE RESTRICT,
      CONSTRAINT fk_driver_availability_created_by
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT chk_driver_availability_status CHECK (
        availability_status IN ('AVAILABLE', 'UNAVAILABLE')
      ),
      CONSTRAINT chk_driver_availability_period CHECK (available_until > available_from),
      CONSTRAINT excl_driver_availability_no_overlap
        EXCLUDE USING gist (
          driver_id WITH =,
          tstzrange(available_from, available_until, '[)') WITH &&
        )
        WHERE (availability_status = 'UNAVAILABLE')
    );

    CREATE INDEX IF NOT EXISTS idx_driver_availability_driver_id
      ON driver_availability (driver_id);
    CREATE INDEX IF NOT EXISTS idx_driver_availability_period
      ON driver_availability (available_from, available_until);
    CREATE INDEX IF NOT EXISTS idx_driver_availability_status
      ON driver_availability (availability_status);

    DROP TRIGGER IF EXISTS trg_driver_availability_set_updated_at ON driver_availability;
    CREATE TRIGGER trg_driver_availability_set_updated_at
      BEFORE UPDATE ON driver_availability
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    CREATE INDEX IF NOT EXISTS idx_trips_driver_active
      ON trips (driver_id, trip_date)
      WHERE trip_status IN ('SCHEDULED', 'IN_PROGRESS', 'DELAYED');
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP INDEX IF EXISTS idx_trips_driver_active;
    DROP TRIGGER IF EXISTS trg_driver_availability_set_updated_at ON driver_availability;
    DROP TABLE IF EXISTS driver_availability;
    DROP INDEX IF EXISTS idx_driver_profiles_license_verification;
    DROP INDEX IF EXISTS idx_driver_profiles_department;
    DROP INDEX IF EXISTS uq_driver_profiles_employee_id_lower;

    ALTER TABLE driver_profiles DROP CONSTRAINT IF EXISTS chk_driver_profiles_employment_status;
    ALTER TABLE driver_profiles DROP CONSTRAINT IF EXISTS chk_driver_profiles_license_verification_status;
    ALTER TABLE driver_profiles DROP CONSTRAINT IF EXISTS chk_driver_profiles_employee_id;
    ALTER TABLE driver_profiles DROP CONSTRAINT IF EXISTS uq_driver_profiles_employee_id;

    ALTER TABLE driver_profiles
      ADD CONSTRAINT chk_driver_profiles_employment_status CHECK (
        employment_status IN ('ACTIVE', 'ON_LEAVE', 'INACTIVE', 'TERMINATED')
      );

    ALTER TABLE driver_profiles
      DROP COLUMN IF EXISTS remarks,
      DROP COLUMN IF EXISTS emergency_contact_phone,
      DROP COLUMN IF EXISTS emergency_contact_name,
      DROP COLUMN IF EXISTS address,
      DROP COLUMN IF EXISTS license_verification_status,
      DROP COLUMN IF EXISTS joining_date,
      DROP COLUMN IF EXISTS department,
      DROP COLUMN IF EXISTS employee_id;
  `);
};
