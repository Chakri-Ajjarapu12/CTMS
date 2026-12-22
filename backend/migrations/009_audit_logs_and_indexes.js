/* eslint-disable camelcase */

exports.shorthands = undefined;

/**
 * Migration 009: Create audit_logs table and additional composite/partial indexes.
 *
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.up = (pgm) => {
  pgm.sql(`
    -- TABLE 17: audit_logs
    CREATE TABLE IF NOT EXISTS audit_logs (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      user_id UUID,
      action VARCHAR(80) NOT NULL,
      entity_type VARCHAR(80) NOT NULL,
      entity_id VARCHAR(100),
      old_values JSONB,
      new_values JSONB,
      ip_address INET,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT fk_audit_logs_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
      CONSTRAINT chk_audit_logs_action_nonempty CHECK (BTRIM(action) <> ''),
      CONSTRAINT chk_audit_logs_entity_type_nonempty CHECK (BTRIM(entity_type) <> '')
    );

    CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs (user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_type ON audit_logs (entity_type);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_lookup ON audit_logs (entity_type, entity_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at DESC);

    -- Additional partial indexes for frequent operational queries.
    CREATE INDEX IF NOT EXISTS idx_vehicles_available_type
      ON vehicles (vehicle_type, seating_capacity)
      WHERE (status = 'AVAILABLE');

    CREATE INDEX IF NOT EXISTS idx_schedules_active_route
      ON schedules (route_id, departure_time)
      WHERE (is_active = TRUE);

    CREATE INDEX IF NOT EXISTS idx_trips_active_status
      ON trips (trip_date, vehicle_id)
      WHERE (trip_status IN ('SCHEDULED', 'IN_PROGRESS', 'DELAYED'));

    CREATE INDEX IF NOT EXISTS idx_vehicle_requests_pending
      ON vehicle_requests (travel_date, created_at)
      WHERE (request_status = 'PENDING');
  `);
};

/**
 * @param {import('node-pg-migrate').MigrationBuilder} pgm
 */
exports.down = (pgm) => {
  pgm.sql(`
    DROP INDEX IF EXISTS idx_vehicle_requests_pending;
    DROP INDEX IF EXISTS idx_trips_active_status;
    DROP INDEX IF EXISTS idx_schedules_active_route;
    DROP INDEX IF EXISTS idx_vehicles_available_type;

    DROP TABLE IF EXISTS audit_logs;
  `);
};
