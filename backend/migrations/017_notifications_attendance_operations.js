/* eslint-disable camelcase */

exports.shorthands = undefined;

/**
 * Migration 017: Notifications, Preferences, Outbox, Announcements,
 * Passenger Attendance, Audit Logs, and Operational Issues.
 *
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.up = (pgm) => {
  pgm.sql(`
    -- 1. Extend notifications table with category, action_url, read_at, archived_at
    ALTER TABLE notifications
      ADD COLUMN IF NOT EXISTS category VARCHAR(50),
      ADD COLUMN IF NOT EXISTS action_url VARCHAR(255),
      ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

    UPDATE notifications SET category = notification_type WHERE category IS NULL;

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
          'GENERAL',
          'SCHEDULE_PUBLISHED',
          'SCHEDULE_UPDATED',
          'SCHEDULE_CANCELLED',
          'TRIP_STARTED',
          'TRIP_DELAYED',
          'BUS_APPROACHING',
          'BUS_ARRIVED',
          'PASSENGER_BOARDED',
          'PASSENGER_DROPPED',
          'MISSED_PICKUP',
          'TRANSPORT_PASS_EXPIRING',
          'TRANSPORT_PASS_REVOKED',
          'DRIVER_ASSIGNMENT_CHANGED',
          'VEHICLE_ASSIGNMENT_CHANGED',
          'GENERAL_ANNOUNCEMENT',
          'OPERATIONAL_ALERT'
        )
      );

    CREATE INDEX IF NOT EXISTS idx_notifications_category ON notifications (category);
    CREATE INDEX IF NOT EXISTS idx_notifications_archived_at ON notifications (archived_at);

    -- Extend device_tokens for safe invalid-token handling
    ALTER TABLE device_tokens
      ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS invalidated_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS invalidation_reason TEXT;

    -- 2. notification_preferences
    CREATE TABLE IF NOT EXISTS notification_preferences (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      category VARCHAR(50) NOT NULL,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      is_mandatory BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_notif_prefs_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT uq_notif_prefs_user_category UNIQUE (user_id, category),
      CONSTRAINT chk_notif_prefs_mandatory CHECK (NOT is_mandatory OR enabled = TRUE)
    );

    CREATE INDEX IF NOT EXISTS idx_notif_prefs_user_id ON notification_preferences (user_id);

    DROP TRIGGER IF EXISTS trg_notification_preferences_set_updated_at ON notification_preferences;
    CREATE TRIGGER trg_notification_preferences_set_updated_at
      BEFORE UPDATE ON notification_preferences
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    -- 3. notification_outbox (reliable push delivery & retry tracking)
    CREATE TABLE IF NOT EXISTS notification_outbox (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      notification_id UUID,
      user_id UUID NOT NULL,
      channel VARCHAR(20) NOT NULL DEFAULT 'FCM_PUSH',
      delivery_status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      next_retry_at TIMESTAMPTZ,
      delivered_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_notif_outbox_notification_id FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE,
      CONSTRAINT fk_notif_outbox_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT chk_notif_outbox_channel CHECK (channel IN ('IN_APP', 'FCM_PUSH')),
      CONSTRAINT chk_notif_outbox_status CHECK (delivery_status IN ('PENDING', 'SENT', 'FAILED', 'SKIPPED'))
    );

    CREATE INDEX IF NOT EXISTS idx_notif_outbox_pending
      ON notification_outbox (delivery_status, next_retry_at)
      WHERE delivery_status = 'PENDING';
    CREATE INDEX IF NOT EXISTS idx_notif_outbox_notification ON notification_outbox (notification_id);

    DROP TRIGGER IF EXISTS trg_notification_outbox_set_updated_at ON notification_outbox;
    CREATE TRIGGER trg_notification_outbox_set_updated_at
      BEFORE UPDATE ON notification_outbox
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    -- 4. announcements
    CREATE TABLE IF NOT EXISTS announcements (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      title VARCHAR(200) NOT NULL,
      message TEXT NOT NULL,
      target_roles TEXT[] NOT NULL,
      target_departments TEXT[],
      target_route_id UUID,
      status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
      scheduled_for TIMESTAMPTZ,
      published_at TIMESTAMPTZ,
      recipient_count INTEGER NOT NULL DEFAULT 0,
      created_by UUID NOT NULL,
      published_by UUID,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_announcements_target_route FOREIGN KEY (target_route_id) REFERENCES routes(id) ON DELETE SET NULL,
      CONSTRAINT fk_announcements_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT fk_announcements_published_by FOREIGN KEY (published_by) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT chk_announcements_title_nonempty CHECK (BTRIM(title) <> ''),
      CONSTRAINT chk_announcements_message_nonempty CHECK (BTRIM(message) <> ''),
      CONSTRAINT chk_announcements_roles CHECK (
        COALESCE(array_length(target_roles, 1), 0) >= 1
        AND target_roles <@ ARRAY['STUDENT', 'STAFF', 'DRIVER', 'ADMIN']::TEXT[]
      ),
      CONSTRAINT chk_announcements_status CHECK (status IN ('DRAFT', 'SCHEDULED', 'PUBLISHED', 'CANCELLED'))
    );

    CREATE INDEX IF NOT EXISTS idx_announcements_status ON announcements (status);
    CREATE INDEX IF NOT EXISTS idx_announcements_scheduled
      ON announcements (scheduled_for)
      WHERE status = 'SCHEDULED';

    DROP TRIGGER IF EXISTS trg_announcements_set_updated_at ON announcements;
    CREATE TRIGGER trg_announcements_set_updated_at
      BEFORE UPDATE ON announcements
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    -- 5. trip_attendance
    CREATE TABLE IF NOT EXISTS trip_attendance (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      trip_id UUID NOT NULL,
      passenger_allocation_id UUID NOT NULL,
      passenger_user_id UUID NOT NULL,
      boarding_stop_id UUID NOT NULL,
      dropoff_stop_id UUID,
      attendance_status VARCHAR(20) NOT NULL DEFAULT 'EXPECTED',
      boarded_at TIMESTAMPTZ,
      dropped_off_at TIMESTAMPTZ,
      verification_method VARCHAR(20) NOT NULL DEFAULT 'MANUAL',
      recorded_by UUID,
      remarks TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT uq_trip_attendance_trip_allocation UNIQUE (trip_id, passenger_allocation_id),
      CONSTRAINT fk_trip_attendance_trip_id FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE RESTRICT,
      CONSTRAINT fk_trip_attendance_allocation_id FOREIGN KEY (passenger_allocation_id) REFERENCES passenger_allocations(id) ON DELETE RESTRICT,
      CONSTRAINT fk_trip_attendance_user_id FOREIGN KEY (passenger_user_id) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT fk_trip_attendance_boarding_stop FOREIGN KEY (boarding_stop_id) REFERENCES stops(id) ON DELETE RESTRICT,
      CONSTRAINT fk_trip_attendance_dropoff_stop FOREIGN KEY (dropoff_stop_id) REFERENCES stops(id) ON DELETE RESTRICT,
      CONSTRAINT fk_trip_attendance_recorded_by FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT chk_trip_attendance_status CHECK (
        attendance_status IN ('EXPECTED', 'BOARDED', 'DROPPED_OFF', 'ABSENT', 'MISSED_PICKUP', 'CANCELLED')
      ),
      CONSTRAINT chk_trip_attendance_method CHECK (
        verification_method IN ('MANUAL', 'QR_SCAN', 'SYSTEM_ALERT')
      )
    );

    CREATE INDEX IF NOT EXISTS idx_trip_attendance_trip_id ON trip_attendance (trip_id);
    CREATE INDEX IF NOT EXISTS idx_trip_attendance_user_id ON trip_attendance (passenger_user_id);
    CREATE INDEX IF NOT EXISTS idx_trip_attendance_status ON trip_attendance (attendance_status);

    DROP TRIGGER IF EXISTS trg_trip_attendance_set_updated_at ON trip_attendance;
    CREATE TRIGGER trg_trip_attendance_set_updated_at
      BEFORE UPDATE ON trip_attendance
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    -- 6. attendance_audit_logs
    CREATE TABLE IF NOT EXISTS attendance_audit_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      attendance_id UUID NOT NULL,
      changed_by UUID NOT NULL,
      old_status VARCHAR(20),
      new_status VARCHAR(20) NOT NULL,
      reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_att_audit_attendance_id FOREIGN KEY (attendance_id) REFERENCES trip_attendance(id) ON DELETE CASCADE,
      CONSTRAINT fk_att_audit_changed_by FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_att_audit_attendance_id
      ON attendance_audit_logs (attendance_id, created_at DESC);

    -- 7. operational_issues
    CREATE TABLE IF NOT EXISTS operational_issues (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      trip_id UUID NOT NULL,
      driver_id UUID NOT NULL,
      vehicle_id UUID NOT NULL,
      issue_type VARCHAR(40) NOT NULL,
      description TEXT NOT NULL,
      severity VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
      delay_minutes INTEGER,
      latitude NUMERIC(9, 6),
      longitude NUMERIC(9, 6),
      status VARCHAR(20) NOT NULL DEFAULT 'OPEN',
      reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      resolved_by UUID,
      resolved_at TIMESTAMPTZ,
      admin_notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_op_issues_trip_id FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE RESTRICT,
      CONSTRAINT fk_op_issues_driver_id FOREIGN KEY (driver_id) REFERENCES driver_profiles(id) ON DELETE RESTRICT,
      CONSTRAINT fk_op_issues_vehicle_id FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE RESTRICT,
      CONSTRAINT fk_op_issues_resolved_by FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT chk_op_issues_type CHECK (
        issue_type IN ('TRAFFIC_DELAY', 'VEHICLE_BREAKDOWN', 'ROUTE_OBSTRUCTION', 'ACCIDENT_EMERGENCY', 'GPS_ISSUE', 'OTHER')
      ),
      CONSTRAINT chk_op_issues_severity CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
      CONSTRAINT chk_op_issues_status CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED')),
      CONSTRAINT chk_op_issues_delay CHECK (delay_minutes IS NULL OR delay_minutes >= 0),
      CONSTRAINT chk_op_issues_lat CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
      CONSTRAINT chk_op_issues_lng CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180))
    );

    CREATE INDEX IF NOT EXISTS idx_op_issues_trip_id ON operational_issues (trip_id);
    CREATE INDEX IF NOT EXISTS idx_op_issues_status ON operational_issues (status);
    CREATE INDEX IF NOT EXISTS idx_op_issues_severity ON operational_issues (severity);
    CREATE INDEX IF NOT EXISTS idx_op_issues_reported_at ON operational_issues (reported_at DESC);

    DROP TRIGGER IF EXISTS trg_operational_issues_set_updated_at ON operational_issues;
    CREATE TRIGGER trg_operational_issues_set_updated_at
      BEFORE UPDATE ON operational_issues
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();
  `);
};

/**
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER IF EXISTS trg_operational_issues_set_updated_at ON operational_issues;
    DROP TABLE IF EXISTS operational_issues;

    DROP TABLE IF EXISTS attendance_audit_logs;

    DROP TRIGGER IF EXISTS trg_trip_attendance_set_updated_at ON trip_attendance;
    DROP TABLE IF EXISTS trip_attendance;

    DROP TRIGGER IF EXISTS trg_announcements_set_updated_at ON announcements;
    DROP TABLE IF EXISTS announcements;

    DROP TRIGGER IF EXISTS trg_notification_outbox_set_updated_at ON notification_outbox;
    DROP TABLE IF EXISTS notification_outbox;

    DROP TRIGGER IF EXISTS trg_notification_preferences_set_updated_at ON notification_preferences;
    DROP TABLE IF EXISTS notification_preferences;

    ALTER TABLE device_tokens
      DROP COLUMN IF EXISTS invalidation_reason,
      DROP COLUMN IF EXISTS invalidated_at,
      DROP COLUMN IF EXISTS last_used_at;

    DROP INDEX IF EXISTS idx_notifications_archived_at;
    DROP INDEX IF EXISTS idx_notifications_category;
    ALTER TABLE notifications
      DROP COLUMN IF EXISTS archived_at,
      DROP COLUMN IF EXISTS read_at,
      DROP COLUMN IF EXISTS action_url,
      DROP COLUMN IF EXISTS category;
  `);
};
