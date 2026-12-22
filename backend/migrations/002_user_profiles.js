/* eslint-disable camelcase */

exports.shorthands = undefined;

/**
 * Migration 002: Create student_profiles, staff_profiles, and driver_profiles tables.
 *
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.up = (pgm) => {
  pgm.sql(`
    -- TABLE 3: student_profiles
    CREATE TABLE IF NOT EXISTS student_profiles (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      student_registration_number VARCHAR(50) NOT NULL,
      department VARCHAR(100) NOT NULL,
      academic_year VARCHAR(20) NOT NULL,
      semester SMALLINT,
      section VARCHAR(20),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_student_profiles_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT uq_student_profiles_user_id UNIQUE (user_id),
      CONSTRAINT uq_student_profiles_reg_number UNIQUE (student_registration_number),
      CONSTRAINT chk_student_profiles_reg_nonempty CHECK (BTRIM(student_registration_number) <> ''),
      CONSTRAINT chk_student_profiles_semester CHECK (semester IS NULL OR (semester >= 1 AND semester <= 12))
    );

    CREATE INDEX IF NOT EXISTS idx_student_profiles_department ON student_profiles (department);
    CREATE INDEX IF NOT EXISTS idx_student_profiles_academic_year ON student_profiles (academic_year);

    DROP TRIGGER IF EXISTS trg_student_profiles_set_updated_at ON student_profiles;
    CREATE TRIGGER trg_student_profiles_set_updated_at
      BEFORE UPDATE ON student_profiles
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    -- TABLE 4: staff_profiles
    CREATE TABLE IF NOT EXISTS staff_profiles (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      employee_id VARCHAR(50) NOT NULL,
      department VARCHAR(100) NOT NULL,
      designation VARCHAR(100) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_staff_profiles_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT uq_staff_profiles_user_id UNIQUE (user_id),
      CONSTRAINT uq_staff_profiles_employee_id UNIQUE (employee_id),
      CONSTRAINT chk_staff_profiles_emp_nonempty CHECK (BTRIM(employee_id) <> '')
    );

    CREATE INDEX IF NOT EXISTS idx_staff_profiles_department ON staff_profiles (department);

    DROP TRIGGER IF EXISTS trg_staff_profiles_set_updated_at ON staff_profiles;
    CREATE TRIGGER trg_staff_profiles_set_updated_at
      BEFORE UPDATE ON staff_profiles
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    -- TABLE 5: driver_profiles
    CREATE TABLE IF NOT EXISTS driver_profiles (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      license_number VARCHAR(60) NOT NULL,
      license_expiry_date DATE NOT NULL,
      experience_years NUMERIC(4, 1) NOT NULL DEFAULT 0,
      employment_status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_driver_profiles_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT uq_driver_profiles_user_id UNIQUE (user_id),
      CONSTRAINT uq_driver_profiles_license_number UNIQUE (license_number),
      CONSTRAINT chk_driver_profiles_license_nonempty CHECK (BTRIM(license_number) <> ''),
      CONSTRAINT chk_driver_profiles_experience_years CHECK (experience_years >= 0),
      CONSTRAINT chk_driver_profiles_employment_status CHECK (
        employment_status IN ('ACTIVE', 'ON_LEAVE', 'INACTIVE', 'TERMINATED')
      )
    );

    CREATE INDEX IF NOT EXISTS idx_driver_profiles_employment_status ON driver_profiles (employment_status);
    CREATE INDEX IF NOT EXISTS idx_driver_profiles_license_expiry ON driver_profiles (license_expiry_date);

    DROP TRIGGER IF EXISTS trg_driver_profiles_set_updated_at ON driver_profiles;
    CREATE TRIGGER trg_driver_profiles_set_updated_at
      BEFORE UPDATE ON driver_profiles
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();
  `);
};

/**
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER IF EXISTS trg_driver_profiles_set_updated_at ON driver_profiles;
    DROP TABLE IF EXISTS driver_profiles;

    DROP TRIGGER IF EXISTS trg_staff_profiles_set_updated_at ON staff_profiles;
    DROP TABLE IF EXISTS staff_profiles;

    DROP TRIGGER IF EXISTS trg_student_profiles_set_updated_at ON student_profiles;
    DROP TABLE IF EXISTS student_profiles;
  `);
};
