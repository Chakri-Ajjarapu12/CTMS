/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE schedules
      ADD COLUMN IF NOT EXISTS schedule_code VARCHAR(40),
      ADD COLUMN IF NOT EXISTS schedule_type VARCHAR(20) NOT NULL DEFAULT 'REGULAR',
      ADD COLUMN IF NOT EXISTS passenger_limit INTEGER,
      ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
      ADD COLUMN IF NOT EXISTS description TEXT,
      ADD COLUMN IF NOT EXISTS created_by UUID,
      ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
      ADD COLUMN IF NOT EXISTS cancelled_by UUID,
      ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;

    UPDATE schedules SET schedule_code =
      'SCH-' || UPPER(SUBSTR(REPLACE(id::text,'-',''),1,8))
      WHERE schedule_code IS NULL;

    ALTER TABLE schedules ALTER COLUMN schedule_code SET NOT NULL;

    ALTER TABLE schedules DROP CONSTRAINT IF EXISTS chk_schedules_times;
    ALTER TABLE schedules DROP CONSTRAINT IF EXISTS chk_schedules_schedule_type;
    ALTER TABLE schedules DROP CONSTRAINT IF EXISTS chk_schedules_status;
    ALTER TABLE schedules DROP CONSTRAINT IF EXISTS chk_schedules_passenger_limit;
    ALTER TABLE schedules DROP CONSTRAINT IF EXISTS uq_schedules_schedule_code;
    ALTER TABLE schedules DROP CONSTRAINT IF EXISTS fk_schedules_created_by;
    ALTER TABLE schedules DROP CONSTRAINT IF EXISTS fk_schedules_cancelled_by;

    ALTER TABLE schedules
      ADD CONSTRAINT uq_schedules_schedule_code UNIQUE (schedule_code),
      ADD CONSTRAINT chk_schedules_schedule_type CHECK (
        schedule_type IN ('REGULAR','MORNING','AFTERNOON','EVENING','SPECIAL','EVENT')
      ),
      ADD CONSTRAINT chk_schedules_status CHECK (
        status IN ('DRAFT','PUBLISHED','ACTIVE','COMPLETED','CANCELLED','ARCHIVED')
      ),
      ADD CONSTRAINT chk_schedules_passenger_limit CHECK (
        passenger_limit IS NULL OR passenger_limit > 0
      ),
      ADD CONSTRAINT fk_schedules_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
      ADD CONSTRAINT fk_schedules_cancelled_by FOREIGN KEY (cancelled_by) REFERENCES users(id) ON DELETE RESTRICT;

    CREATE UNIQUE INDEX IF NOT EXISTS uq_schedules_schedule_code_lower
      ON schedules (LOWER(schedule_code));
    CREATE INDEX IF NOT EXISTS idx_schedules_status ON schedules(status);
    CREATE INDEX IF NOT EXISTS idx_schedules_type ON schedules(schedule_type);
    CREATE INDEX IF NOT EXISTS idx_schedules_effective_dates
      ON schedules(effective_from,effective_until);

    ALTER TABLE trips DROP CONSTRAINT IF EXISTS chk_trips_scheduled_times;

    CREATE TABLE IF NOT EXISTS schedule_exceptions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      schedule_id UUID NOT NULL,
      exception_date DATE NOT NULL,
      exception_type VARCHAR(20) NOT NULL,
      reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_schedule_exceptions_schedule_id
        FOREIGN KEY(schedule_id) REFERENCES schedules(id) ON DELETE CASCADE,
      CONSTRAINT uq_schedule_exceptions_schedule_date UNIQUE(schedule_id,exception_date),
      CONSTRAINT chk_schedule_exceptions_type CHECK (
        exception_type IN ('CANCELLED','HOLIDAY','SPECIAL')
      )
    );
    CREATE INDEX IF NOT EXISTS idx_schedule_exceptions_schedule_date
      ON schedule_exceptions(schedule_id,exception_date);

    CREATE TABLE IF NOT EXISTS schedule_change_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      schedule_id UUID NOT NULL,
      changed_by UUID NOT NULL,
      change_type VARCHAR(40) NOT NULL,
      old_values JSONB,
      new_values JSONB,
      reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_schedule_change_logs_schedule_id
        FOREIGN KEY(schedule_id) REFERENCES schedules(id) ON DELETE RESTRICT,
      CONSTRAINT fk_schedule_change_logs_changed_by
        FOREIGN KEY(changed_by) REFERENCES users(id) ON DELETE RESTRICT
    );
    CREATE INDEX IF NOT EXISTS idx_schedule_change_logs_schedule
      ON schedule_change_logs(schedule_id,created_at DESC);
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP TABLE IF EXISTS schedule_change_logs;
    DROP TABLE IF EXISTS schedule_exceptions;
    DROP INDEX IF EXISTS idx_schedules_effective_dates;
    DROP INDEX IF EXISTS idx_schedules_type;
    DROP INDEX IF EXISTS idx_schedules_status;
    DROP INDEX IF EXISTS uq_schedules_schedule_code_lower;
    ALTER TABLE schedules DROP CONSTRAINT IF EXISTS fk_schedules_cancelled_by;
    ALTER TABLE schedules DROP CONSTRAINT IF EXISTS fk_schedules_created_by;
    ALTER TABLE schedules DROP CONSTRAINT IF EXISTS chk_schedules_passenger_limit;
    ALTER TABLE schedules DROP CONSTRAINT IF EXISTS chk_schedules_status;
    ALTER TABLE schedules DROP CONSTRAINT IF EXISTS chk_schedules_schedule_type;
    ALTER TABLE schedules DROP CONSTRAINT IF EXISTS uq_schedules_schedule_code;
    ALTER TABLE schedules
      DROP COLUMN IF EXISTS cancelled_at,
      DROP COLUMN IF EXISTS cancelled_by,
      DROP COLUMN IF EXISTS cancellation_reason,
      DROP COLUMN IF EXISTS created_by,
      DROP COLUMN IF EXISTS description,
      DROP COLUMN IF EXISTS status,
      DROP COLUMN IF EXISTS passenger_limit,
      DROP COLUMN IF EXISTS schedule_type,
      DROP COLUMN IF EXISTS schedule_code,
      ADD CONSTRAINT chk_schedules_times CHECK (
        estimated_arrival_time > departure_time
      );
  `);
};
