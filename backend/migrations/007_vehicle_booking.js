/* eslint-disable camelcase */

exports.shorthands = undefined;

/**
 * Migration 007: Create vehicle_requests and vehicle_allocations tables with GiST
 * exclusion constraints to prevent overlapping active vehicle and driver bookings.
 *
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.up = (pgm) => {
  pgm.sql(`
    -- TABLE 13: vehicle_requests
    CREATE TABLE IF NOT EXISTS vehicle_requests (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      requester_id UUID NOT NULL,
      purpose TEXT NOT NULL,
      destination VARCHAR(200) NOT NULL,
      travel_date DATE NOT NULL,
      departure_time TIME NOT NULL,
      expected_return_time TIME NOT NULL,
      passenger_count INTEGER NOT NULL,
      additional_requirements TEXT,
      request_status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
      admin_remarks TEXT,
      reviewed_by UUID,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_vehicle_requests_requester_id FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT fk_vehicle_requests_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT chk_vehicle_requests_purpose_nonempty CHECK (BTRIM(purpose) <> ''),
      CONSTRAINT chk_vehicle_requests_destination_nonempty CHECK (BTRIM(destination) <> ''),
      CONSTRAINT chk_vehicle_requests_passenger_count CHECK (passenger_count > 0),
      CONSTRAINT chk_vehicle_requests_times CHECK (expected_return_time > departure_time),
      CONSTRAINT chk_vehicle_requests_status CHECK (
        request_status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')
      ),
      CONSTRAINT chk_vehicle_requests_review_consistency CHECK (
        (reviewed_by IS NULL AND reviewed_at IS NULL)
        OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
      )
    );

    CREATE INDEX IF NOT EXISTS idx_vehicle_requests_requester_id ON vehicle_requests (requester_id);
    CREATE INDEX IF NOT EXISTS idx_vehicle_requests_status ON vehicle_requests (request_status);
    CREATE INDEX IF NOT EXISTS idx_vehicle_requests_travel_date ON vehicle_requests (travel_date);
    CREATE INDEX IF NOT EXISTS idx_vehicle_requests_reviewed_by ON vehicle_requests (reviewed_by);

    DROP TRIGGER IF EXISTS trg_vehicle_requests_set_updated_at ON vehicle_requests;
    CREATE TRIGGER trg_vehicle_requests_set_updated_at
      BEFORE UPDATE ON vehicle_requests
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    -- TABLE 14: vehicle_allocations
    CREATE TABLE IF NOT EXISTS vehicle_allocations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      request_id UUID NOT NULL,
      vehicle_id UUID NOT NULL,
      driver_id UUID,
      booking_start TIMESTAMPTZ NOT NULL,
      booking_end TIMESTAMPTZ NOT NULL,
      allocation_status VARCHAR(20) NOT NULL DEFAULT 'RESERVED',
      allocated_by UUID NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_vehicle_allocations_request_id FOREIGN KEY (request_id) REFERENCES vehicle_requests(id) ON DELETE RESTRICT,
      CONSTRAINT fk_vehicle_allocations_vehicle_id FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE RESTRICT,
      CONSTRAINT fk_vehicle_allocations_driver_id FOREIGN KEY (driver_id) REFERENCES driver_profiles(id) ON DELETE RESTRICT,
      CONSTRAINT fk_vehicle_allocations_allocated_by FOREIGN KEY (allocated_by) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT uq_vehicle_allocations_request_id UNIQUE (request_id),
      CONSTRAINT chk_vehicle_allocations_period CHECK (booking_end > booking_start),
      CONSTRAINT chk_vehicle_allocations_status CHECK (
        allocation_status IN ('RESERVED', 'CONFIRMED', 'COMPLETED', 'CANCELLED')
      ),
      -- Prevent overlapping RESERVED or CONFIRMED bookings for the same vehicle.
      -- Half-open '[)' ranges allow back-to-back bookings ending and starting at the same instant.
      CONSTRAINT excl_vehicle_allocations_no_vehicle_overlap
        EXCLUDE USING gist (
          vehicle_id WITH =,
          tstzrange(booking_start, booking_end, '[)') WITH &&
        )
        WHERE (allocation_status IN ('RESERVED', 'CONFIRMED')),
      -- Prevent overlapping RESERVED or CONFIRMED assignments for the same driver.
      CONSTRAINT excl_vehicle_allocations_no_driver_overlap
        EXCLUDE USING gist (
          driver_id WITH =,
          tstzrange(booking_start, booking_end, '[)') WITH &&
        )
        WHERE (driver_id IS NOT NULL AND allocation_status IN ('RESERVED', 'CONFIRMED'))
    );

    CREATE INDEX IF NOT EXISTS idx_vehicle_allocations_vehicle_id ON vehicle_allocations (vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_vehicle_allocations_driver_id ON vehicle_allocations (driver_id);
    CREATE INDEX IF NOT EXISTS idx_vehicle_allocations_status ON vehicle_allocations (allocation_status);
    CREATE INDEX IF NOT EXISTS idx_vehicle_allocations_period ON vehicle_allocations (booking_start, booking_end);

    DROP TRIGGER IF EXISTS trg_vehicle_allocations_set_updated_at ON vehicle_allocations;
    CREATE TRIGGER trg_vehicle_allocations_set_updated_at
      BEFORE UPDATE ON vehicle_allocations
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();
  `);
};

/**
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER IF EXISTS trg_vehicle_allocations_set_updated_at ON vehicle_allocations;
    DROP TABLE IF EXISTS vehicle_allocations;

    DROP TRIGGER IF EXISTS trg_vehicle_requests_set_updated_at ON vehicle_requests;
    DROP TABLE IF EXISTS vehicle_requests;
  `);
};
