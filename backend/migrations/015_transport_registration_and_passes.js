/* eslint-disable camelcase */

exports.shorthands = undefined;

/**
 * Migration 015: Student & Staff Transportation Registration, Passenger Allocation,
 * Digital Transport Pass, and Change Request tables.
 *
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.up = (pgm) => {
  pgm.sql(`
    -- Sequences for human-readable institutional identifiers
    CREATE SEQUENCE IF NOT EXISTS seq_transport_application_number START WITH 1001 INCREMENT BY 1;
    CREATE SEQUENCE IF NOT EXISTS seq_passenger_code START WITH 1001 INCREMENT BY 1;
    CREATE SEQUENCE IF NOT EXISTS seq_transport_pass_number START WITH 1001 INCREMENT BY 1;

    -- Extend notifications table cleanly for transport registration & pass events
    ALTER TABLE notifications DROP CONSTRAINT IF EXISTS chk_notifications_type;
    ALTER TABLE notifications
      ADD CONSTRAINT chk_notifications_type CHECK (
        notification_type IN (
          'BUS_DELAY',
          'SCHEDULE_CHANGE',
          'TRIP_UPDATE',
          'BOOKING_UPDATE',
          'APPLICATION_UPDATE',
          'PASS_UPDATE',
          'CHANGE_REQUEST_UPDATE',
          'RENEWAL_UPDATE',
          'SYSTEM_ALERT',
          'GENERAL'
        )
      );

    ALTER TABLE notifications
      ADD COLUMN IF NOT EXISTS dedup_key VARCHAR(160);

    CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_dedup_key
      ON notifications (dedup_key)
      WHERE dedup_key IS NOT NULL;

    -- 1. transport_applications
    CREATE TABLE IF NOT EXISTS transport_applications (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      application_number VARCHAR(40) NOT NULL,
      user_id UUID NOT NULL,
      applicant_type VARCHAR(20) NOT NULL,
      academic_period VARCHAR(60) NOT NULL,
      application_type VARCHAR(20) NOT NULL DEFAULT 'NEW',
      renewed_from_application_id UUID,
      renewed_from_allocation_id UUID,
      route_id UUID NOT NULL,
      boarding_stop_id UUID NOT NULL,
      dropoff_stop_id UUID,
      schedule_id UUID NOT NULL,
      transport_start_date DATE NOT NULL,
      transport_end_date DATE NOT NULL,
      special_requirements TEXT,
      additional_notes TEXT,
      supporting_document_name VARCHAR(255),
      supporting_document_url TEXT,
      emergency_contact_name VARCHAR(150) NOT NULL,
      emergency_contact_relationship VARCHAR(80) NOT NULL,
      emergency_contact_phone VARCHAR(20) NOT NULL,
      confirmed_accuracy BOOLEAN NOT NULL DEFAULT FALSE,
      status VARCHAR(30) NOT NULL DEFAULT 'DRAFT',
      rejection_reason TEXT,
      waitlist_note TEXT,
      waitlist_position INTEGER,
      info_request_note TEXT,
      admin_notes TEXT,
      submitted_at TIMESTAMPTZ,
      reviewed_by UUID,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT uq_transport_applications_number UNIQUE (application_number),
      CONSTRAINT fk_transport_applications_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT fk_transport_applications_renewed_from_app FOREIGN KEY (renewed_from_application_id) REFERENCES transport_applications(id) ON DELETE RESTRICT,
      CONSTRAINT fk_transport_applications_route_id FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE RESTRICT,
      CONSTRAINT fk_transport_applications_boarding_stop FOREIGN KEY (boarding_stop_id) REFERENCES stops(id) ON DELETE RESTRICT,
      CONSTRAINT fk_transport_applications_dropoff_stop FOREIGN KEY (dropoff_stop_id) REFERENCES stops(id) ON DELETE RESTRICT,
      CONSTRAINT fk_transport_applications_schedule_id FOREIGN KEY (schedule_id) REFERENCES schedules(id) ON DELETE RESTRICT,
      CONSTRAINT fk_transport_applications_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT chk_transport_applications_applicant_type CHECK (applicant_type IN ('STUDENT', 'STAFF')),
      CONSTRAINT chk_transport_applications_app_type CHECK (application_type IN ('NEW', 'RENEWAL')),
      CONSTRAINT chk_transport_applications_period_nonempty CHECK (BTRIM(academic_period) <> ''),
      CONSTRAINT chk_transport_applications_dates CHECK (transport_end_date >= transport_start_date),
      CONSTRAINT chk_transport_applications_emergency_nonempty CHECK (
        BTRIM(emergency_contact_name) <> ''
        AND BTRIM(emergency_contact_relationship) <> ''
        AND BTRIM(emergency_contact_phone) <> ''
      ),
      CONSTRAINT chk_transport_applications_status CHECK (
        status IN ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'WAITLISTED', 'CANCELLED')
      ),
      CONSTRAINT chk_transport_applications_rejection_reason CHECK (
        status <> 'REJECTED' OR (rejection_reason IS NOT NULL AND BTRIM(rejection_reason) <> '')
      ),
      CONSTRAINT chk_transport_applications_waitlist_pos CHECK (
        waitlist_position IS NULL OR waitlist_position > 0
      )
    );

    -- Prevent duplicate active/in-flight applications for the same user in the same academic period
    CREATE UNIQUE INDEX IF NOT EXISTS uq_transport_applications_active_period
      ON transport_applications (user_id, LOWER(academic_period))
      WHERE status IN ('SUBMITTED', 'UNDER_REVIEW', 'WAITLISTED', 'APPROVED');

    CREATE INDEX IF NOT EXISTS idx_transport_applications_user_id ON transport_applications (user_id);
    CREATE INDEX IF NOT EXISTS idx_transport_applications_status ON transport_applications (status);
    CREATE INDEX IF NOT EXISTS idx_transport_applications_route_id ON transport_applications (route_id);
    CREATE INDEX IF NOT EXISTS idx_transport_applications_schedule_id ON transport_applications (schedule_id);
    CREATE INDEX IF NOT EXISTS idx_transport_applications_applicant_type ON transport_applications (applicant_type);
    CREATE INDEX IF NOT EXISTS idx_transport_applications_created_at ON transport_applications (created_at DESC);

    DROP TRIGGER IF EXISTS trg_transport_applications_set_updated_at ON transport_applications;
    CREATE TRIGGER trg_transport_applications_set_updated_at
      BEFORE UPDATE ON transport_applications
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    -- 2. transport_application_history
    CREATE TABLE IF NOT EXISTS transport_application_history (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      application_id UUID NOT NULL,
      from_status VARCHAR(30),
      to_status VARCHAR(30) NOT NULL,
      action VARCHAR(50) NOT NULL,
      notes TEXT,
      acted_by UUID NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_transport_app_history_app_id FOREIGN KEY (application_id) REFERENCES transport_applications(id) ON DELETE CASCADE,
      CONSTRAINT fk_transport_app_history_acted_by FOREIGN KEY (acted_by) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_transport_app_history_app_id
      ON transport_application_history (application_id, created_at DESC);

    -- 3. passenger_allocations
    CREATE TABLE IF NOT EXISTS passenger_allocations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      passenger_code VARCHAR(40) NOT NULL,
      application_id UUID NOT NULL,
      user_id UUID NOT NULL,
      applicant_type VARCHAR(20) NOT NULL,
      academic_period VARCHAR(60) NOT NULL,
      schedule_id UUID NOT NULL,
      route_id UUID NOT NULL,
      boarding_stop_id UUID NOT NULL,
      dropoff_stop_id UUID,
      seat_number INTEGER,
      allocation_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
      transport_start_date DATE NOT NULL,
      transport_end_date DATE NOT NULL,
      deactivation_reason TEXT,
      allocated_by UUID NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT uq_passenger_allocations_code UNIQUE (passenger_code),
      CONSTRAINT fk_passenger_allocations_application_id FOREIGN KEY (application_id) REFERENCES transport_applications(id) ON DELETE RESTRICT,
      CONSTRAINT fk_passenger_allocations_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT fk_passenger_allocations_schedule_id FOREIGN KEY (schedule_id) REFERENCES schedules(id) ON DELETE RESTRICT,
      CONSTRAINT fk_passenger_allocations_route_id FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE RESTRICT,
      CONSTRAINT fk_passenger_allocations_boarding_stop FOREIGN KEY (boarding_stop_id) REFERENCES stops(id) ON DELETE RESTRICT,
      CONSTRAINT fk_passenger_allocations_dropoff_stop FOREIGN KEY (dropoff_stop_id) REFERENCES stops(id) ON DELETE RESTRICT,
      CONSTRAINT fk_passenger_allocations_allocated_by FOREIGN KEY (allocated_by) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT chk_passenger_allocations_applicant_type CHECK (applicant_type IN ('STUDENT', 'STAFF')),
      CONSTRAINT chk_passenger_allocations_seat CHECK (seat_number IS NULL OR seat_number > 0),
      CONSTRAINT chk_passenger_allocations_status CHECK (
        allocation_status IN ('ACTIVE', 'SUSPENDED', 'EXPIRED', 'CANCELLED', 'REPLACED')
      ),
      CONSTRAINT chk_passenger_allocations_dates CHECK (transport_end_date >= transport_start_date),
      CONSTRAINT excl_passenger_allocations_no_user_overlap
        EXCLUDE USING gist (
          user_id WITH =,
          daterange(transport_start_date, transport_end_date, '[]') WITH &&
        )
        WHERE (allocation_status = 'ACTIVE')
    );

    ALTER TABLE transport_applications
      DROP CONSTRAINT IF EXISTS fk_transport_applications_renewed_from_alloc;
    ALTER TABLE transport_applications
      ADD CONSTRAINT fk_transport_applications_renewed_from_alloc
      FOREIGN KEY (renewed_from_allocation_id) REFERENCES passenger_allocations(id) ON DELETE RESTRICT;

    CREATE INDEX IF NOT EXISTS idx_passenger_allocations_user_id ON passenger_allocations (user_id);
    CREATE UNIQUE INDEX IF NOT EXISTS uq_passenger_allocations_active_app
      ON passenger_allocations (application_id)
      WHERE allocation_status = 'ACTIVE';
    CREATE INDEX IF NOT EXISTS idx_passenger_allocations_schedule_status
      ON passenger_allocations (schedule_id, allocation_status);
    CREATE INDEX IF NOT EXISTS idx_passenger_allocations_route_id ON passenger_allocations (route_id);
    CREATE INDEX IF NOT EXISTS idx_passenger_allocations_status ON passenger_allocations (allocation_status);
    CREATE INDEX IF NOT EXISTS idx_passenger_allocations_dates
      ON passenger_allocations (transport_start_date, transport_end_date);

    DROP TRIGGER IF EXISTS trg_passenger_allocations_set_updated_at ON passenger_allocations;
    CREATE TRIGGER trg_passenger_allocations_set_updated_at
      BEFORE UPDATE ON passenger_allocations
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    -- 4. transport_passes
    CREATE TABLE IF NOT EXISTS transport_passes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      pass_number VARCHAR(40) NOT NULL,
      passenger_allocation_id UUID NOT NULL,
      user_id UUID NOT NULL,
      verification_token_hash TEXT NOT NULL,
      verification_token_encrypted TEXT NOT NULL,
      valid_from DATE NOT NULL,
      valid_until DATE NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
      status_reason TEXT,
      issued_by UUID NOT NULL,
      issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      suspended_at TIMESTAMPTZ,
      revoked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT uq_transport_passes_pass_number UNIQUE (pass_number),
      CONSTRAINT uq_transport_passes_token_hash UNIQUE (verification_token_hash),
      CONSTRAINT fk_transport_passes_allocation_id FOREIGN KEY (passenger_allocation_id) REFERENCES passenger_allocations(id) ON DELETE RESTRICT,
      CONSTRAINT fk_transport_passes_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT fk_transport_passes_issued_by FOREIGN KEY (issued_by) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT chk_transport_passes_hash_nonempty CHECK (BTRIM(verification_token_hash) <> ''),
      CONSTRAINT chk_transport_passes_validity CHECK (valid_until >= valid_from),
      CONSTRAINT chk_transport_passes_status CHECK (
        status IN ('ACTIVE', 'EXPIRED', 'SUSPENDED', 'REVOKED', 'PENDING')
      )
    );

    -- Only one ACTIVE or PENDING pass per passenger allocation
    CREATE UNIQUE INDEX IF NOT EXISTS uq_transport_passes_active_allocation
      ON transport_passes (passenger_allocation_id)
      WHERE status IN ('ACTIVE', 'PENDING');

    CREATE INDEX IF NOT EXISTS idx_transport_passes_user_id ON transport_passes (user_id);
    CREATE INDEX IF NOT EXISTS idx_transport_passes_status ON transport_passes (status);
    CREATE INDEX IF NOT EXISTS idx_transport_passes_valid_until ON transport_passes (valid_until);

    DROP TRIGGER IF EXISTS trg_transport_passes_set_updated_at ON transport_passes;
    CREATE TRIGGER trg_transport_passes_set_updated_at
      BEFORE UPDATE ON transport_passes
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    -- 5. transport_change_requests
    CREATE TABLE IF NOT EXISTS transport_change_requests (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      passenger_allocation_id UUID NOT NULL,
      user_id UUID NOT NULL,
      requested_route_id UUID NOT NULL,
      requested_boarding_stop_id UUID NOT NULL,
      requested_dropoff_stop_id UUID,
      requested_schedule_id UUID NOT NULL,
      requested_start_date DATE,
      requested_end_date DATE,
      reason TEXT NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
      reviewed_by UUID,
      reviewed_at TIMESTAMPTZ,
      admin_notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_transport_cr_allocation_id FOREIGN KEY (passenger_allocation_id) REFERENCES passenger_allocations(id) ON DELETE RESTRICT,
      CONSTRAINT fk_transport_cr_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT fk_transport_cr_route_id FOREIGN KEY (requested_route_id) REFERENCES routes(id) ON DELETE RESTRICT,
      CONSTRAINT fk_transport_cr_boarding_stop FOREIGN KEY (requested_boarding_stop_id) REFERENCES stops(id) ON DELETE RESTRICT,
      CONSTRAINT fk_transport_cr_dropoff_stop FOREIGN KEY (requested_dropoff_stop_id) REFERENCES stops(id) ON DELETE RESTRICT,
      CONSTRAINT fk_transport_cr_schedule_id FOREIGN KEY (requested_schedule_id) REFERENCES schedules(id) ON DELETE RESTRICT,
      CONSTRAINT fk_transport_cr_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT chk_transport_cr_reason_nonempty CHECK (BTRIM(reason) <> ''),
      CONSTRAINT chk_transport_cr_status CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
      CONSTRAINT chk_transport_cr_dates CHECK (
        requested_end_date IS NULL OR requested_start_date IS NULL OR requested_end_date >= requested_start_date
      )
    );

    -- Only one PENDING change request at a time per passenger allocation
    CREATE UNIQUE INDEX IF NOT EXISTS uq_transport_cr_pending_allocation
      ON transport_change_requests (passenger_allocation_id)
      WHERE status = 'PENDING';

    CREATE INDEX IF NOT EXISTS idx_transport_cr_user_id ON transport_change_requests (user_id);
    CREATE INDEX IF NOT EXISTS idx_transport_cr_status ON transport_change_requests (status);
    CREATE INDEX IF NOT EXISTS idx_transport_cr_created_at ON transport_change_requests (created_at DESC);

    DROP TRIGGER IF EXISTS trg_transport_change_requests_set_updated_at ON transport_change_requests;
    CREATE TRIGGER trg_transport_change_requests_set_updated_at
      BEFORE UPDATE ON transport_change_requests
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();
  `);
};

/**
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER IF EXISTS trg_transport_change_requests_set_updated_at ON transport_change_requests;
    DROP TABLE IF EXISTS transport_change_requests;

    DROP TRIGGER IF EXISTS trg_transport_passes_set_updated_at ON transport_passes;
    DROP TABLE IF EXISTS transport_passes;

    ALTER TABLE transport_applications DROP CONSTRAINT IF EXISTS fk_transport_applications_renewed_from_alloc;

    DROP TRIGGER IF EXISTS trg_passenger_allocations_set_updated_at ON passenger_allocations;
    DROP TABLE IF EXISTS passenger_allocations;

    DROP TABLE IF EXISTS transport_application_history;

    DROP TRIGGER IF EXISTS trg_transport_applications_set_updated_at ON transport_applications;
    DROP TABLE IF EXISTS transport_applications;

    DROP INDEX IF EXISTS uq_notifications_dedup_key;
    ALTER TABLE notifications DROP COLUMN IF EXISTS dedup_key;
    ALTER TABLE notifications DROP CONSTRAINT IF EXISTS chk_notifications_type;
    ALTER TABLE notifications
      ADD CONSTRAINT chk_notifications_type CHECK (
        notification_type IN (
          'BUS_DELAY',
          'SCHEDULE_CHANGE',
          'TRIP_UPDATE',
          'BOOKING_UPDATE',
          'SYSTEM_ALERT',
          'GENERAL'
        )
      );

    DROP SEQUENCE IF EXISTS seq_transport_pass_number;
    DROP SEQUENCE IF EXISTS seq_passenger_code;
    DROP SEQUENCE IF EXISTS seq_transport_application_number;
  `);
};
