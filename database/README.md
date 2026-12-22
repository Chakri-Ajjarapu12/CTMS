# CTMS PostgreSQL Database (`ctms_db`)

**College Transportation Management System (CTMS)** — Aditya Institute of Technology and Management (AITAM)

This document describes the complete **Prompt 2** relational PostgreSQL schema, migrations, role seed script, Entity-Relationship diagram, backup/restore procedures, and troubleshooting guide.

---

## 1. Database Overview

- **Engine**: PostgreSQL 15 or 16+
- **Database Name**: `ctms_db`
- **Migration Tool**: `node-pg-migrate` (direct SQL DDL via JavaScript migration files — no ORM)
- **Extensions**:
  - `pgcrypto` — UUID generation via `gen_random_uuid()`
  - `btree_gist` — GiST exclusion constraints preventing overlapping vehicle and driver bookings
- **Total Tables**: **17** domain tables + `pgmigrations` (tracked automatically by `node-pg-migrate`)
- **Naming & Type Conventions**:
  - Lowercase `snake_case` across tables, columns, constraints, and indexes
  - `UUID` primary keys for core entities; `SMALLINT` identity for `roles`; `BIGINT` identity for high-volume `trip_locations` and `audit_logs`
  - `TIMESTAMPTZ` for timestamps, `DATE` for calendar dates, `TIME` for time-of-day schedules
  - `NUMERIC` for GPS coordinates (`NUMERIC(9,6)`) and distances (`NUMERIC(7,2)`)
  - `JSONB` reserved for audit snapshots (`old_values`, `new_values`)
  - `ON DELETE RESTRICT` to preserve historical operational integrity

---

## 2. Database Creation Instructions

### Option A — Local PostgreSQL

1. Install PostgreSQL 15 or 16 from [postgresql.org](https://www.postgresql.org/download/).
2. Open **SQL Shell (`psql`)** or **pgAdmin 4** and run:

```sql
CREATE DATABASE ctms_db;
```

3. Verify:

```sql
\l
```

### Option B — Docker Compose (Optional)

From the repository root:

```powershell
docker compose up -d
```

This creates PostgreSQL 16 with `ctms_db`, user `postgres`, and default password `ctms_local_dev`.

### Least-Privilege Production Recommendation

Avoid running the application with the `postgres` superuser in production. Create a dedicated application role after migrations run as the schema owner:

```sql
CREATE ROLE ctms_app WITH LOGIN PASSWORD 'REPLACE_WITH_STRONG_PASSWORD';
GRANT CONNECT ON DATABASE ctms_db TO ctms_app;
GRANT USAGE ON SCHEMA public TO ctms_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ctms_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ctms_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ctms_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO ctms_app;
```

---

## 3. Table Descriptions (17 Tables)

### A. User Management

| # | Table | PK | Purpose |
| --- | --- | --- | --- |
| 1 | `roles` | `SMALLINT` | System roles (`ADMIN`, `STUDENT`, `DRIVER`, `STAFF`). |
| 2 | `users` | `UUID` | User accounts with unique case-insensitive email and hashed passwords (`password_hash`). |
| 3 | `student_profiles` | `UUID` | Student metadata linked 1:1 to `users` (`student_registration_number`, department, year, semester, section). |
| 4 | `staff_profiles` | `UUID` | Faculty/staff metadata linked 1:1 to `users` (`employee_id`, department, designation). |
| 5 | `driver_profiles` | `UUID` | Driver credentials linked 1:1 to `users` (`license_number`, expiry, experience, employment status). |

### B. Vehicle Management

| # | Table | PK | Purpose |
| --- | --- | --- | --- |
| 6 | `vehicles` | `UUID` | Institutional fleet (`BUS`, `MINI_BUS`, `CAR`, `VAN`, `OTHER`) with capacity (`> 0`), status, insurance, and service dates. |

### C. Route Management

| # | Table | PK | Purpose |
| --- | --- | --- | --- |
| 7 | `routes` | `UUID` | Campus routes with unique `route_code`, endpoints, distance, duration, and active flag. |
| 8 | `stops` | `UUID` | Physical pickup/drop stops with validated latitude (`-90..90`) and longitude (`-180..180`). |
| 9 | `route_stops` | `UUID` | Ordered mapping between `routes` and `stops`; prevents duplicate `stop_sequence` or duplicate `stop_id` per route. |

### D. Schedule Management

| # | Table | PK | Purpose |
| --- | --- | --- | --- |
| 10 | `schedules` | `UUID` | Recurring route timetables using validated `operating_days` (`TEXT[]` of `MON..SUN`) and effective date ranges. |

### E. Trip & GPS Tracking

| # | Table | PK | Purpose |
| --- | --- | --- | --- |
| 11 | `trips` | `UUID` | Scheduled or unscheduled trip instances tracking status (`SCHEDULED`, `IN_PROGRESS`, `COMPLETED`, `DELAYED`, `CANCELLED`) and delays. |
| 12 | `trip_locations` | `BIGINT` | High-volume, append-only GPS coordinates (`latitude`, `longitude`, `speed`, `heading`, `recorded_at`) indexed for latest-position lookup. |

### F. Vehicle Booking Management

| # | Table | PK | Purpose |
| --- | --- | --- | --- |
| 13 | `vehicle_requests` | `UUID` | Staff vehicle booking requests with passenger count (`> 0`), travel window, and review workflow metadata. |
| 14 | `vehicle_allocations` | `UUID` | Vehicle/driver assignments for approved requests. Uses GiST exclusion constraints (`btree_gist`) on `tstzrange(booking_start, booking_end, '[)')` to block overlapping `RESERVED` or `CONFIRMED` bookings for the same vehicle **or** same driver. |

### G. Notification Management

| # | Table | PK | Purpose |
| --- | --- | --- | --- |
| 15 | `notifications` | `UUID` | Per-user notification inbox (delays, schedule changes, trip updates, booking updates) with read/unread state. |
| 16 | `device_tokens` | `UUID` | FCM push tokens for `ANDROID`, `IOS`, and `WEB` with partial unique index preventing duplicate active tokens. |

### H. Audit Management

| # | Table | PK | Purpose |
| --- | --- | --- | --- |
| 17 | `audit_logs` | `BIGINT` | Immutable audit trail storing `action`, `entity_type`, `entity_id`, `old_values`/`new_values` (`JSONB`), and `ip_address` (`INET`). Never store passwords or tokens here. |

---

## 4. Primary & Foreign Key Relationships

- `roles (1) ──< users (N)` via `users.role_id`
- `users (1) ── (0..1) student_profiles` via `student_profiles.user_id` (`UNIQUE`)
- `users (1) ── (0..1) staff_profiles` via `staff_profiles.user_id` (`UNIQUE`)
- `users (1) ── (0..1) driver_profiles` via `driver_profiles.user_id` (`UNIQUE`)
- `routes (1) ──< route_stops (N) >── (1) stops` via `route_id`, `stop_id`
- `routes (1) ──< schedules (N)`, `vehicles (1) ──< schedules (N)`, `driver_profiles (1) ──< schedules (N)`
- `schedules (0..1) ──< trips (N)` *(nullable for unscheduled trips)*
- `routes (1) ──< trips (N)`, `vehicles (1) ──< trips (N)`, `driver_profiles (1) ──< trips (N)`
- `trips (1) ──< trip_locations (N)` via `trip_id`
- `users (1) ──< vehicle_requests (N)` via `requester_id` and nullable `reviewed_by`
- `vehicle_requests (1) ── (0..1) vehicle_allocations` via `request_id` (`UNIQUE`)
- `vehicles (1) ──< vehicle_allocations (N)`, `driver_profiles (0..1) ──< vehicle_allocations (N)`, `users (1) ──< vehicle_allocations (N)` (`allocated_by`)
- `users (1) ──< notifications (N)` via `user_id`
- `users (1) ──< device_tokens (N)` via `user_id`
- `users (0..1) ──< audit_logs (N)` via `user_id`

---

## 5. Entity-Relationship Diagram (Mermaid)

```mermaid
erDiagram
  roles ||--o{ users : "assigns"
  users ||--o| student_profiles : "has student profile"
  users ||--o| staff_profiles : "has staff profile"
  users ||--o| driver_profiles : "has driver profile"

  routes ||--o{ route_stops : "contains"
  stops ||--o{ route_stops : "included in"

  routes ||--o{ schedules : "scheduled on"
  vehicles ||--o{ schedules : "assigned to"
  driver_profiles ||--o{ schedules : "drives"

  schedules |o--o{ trips : "generates"
  routes ||--o{ trips : "runs along"
  vehicles ||--o{ trips : "operates"
  driver_profiles ||--o{ trips : "operated by"
  trips ||--o{ trip_locations : "records GPS"

  users ||--o{ vehicle_requests : "submits"
  users |o--o{ vehicle_requests : "reviews"
  vehicle_requests ||--o| vehicle_allocations : "fulfilled by"
  vehicles ||--o{ vehicle_allocations : "booked for"
  driver_profiles |o--o{ vehicle_allocations : "assigned to"
  users ||--o{ vehicle_allocations : "allocated by"

  users ||--o{ notifications : "receives"
  users ||--o{ device_tokens : "registers"
  users |o--o{ audit_logs : "triggers"

  roles {
    smallint id PK
    varchar role_name UK
    text description
    timestamptz created_at
  }

  users {
    uuid id PK
    smallint role_id FK
    varchar full_name
    varchar email UK
    varchar phone
    text password_hash
    boolean is_active
    boolean is_verified
    timestamptz created_at
    timestamptz updated_at
  }

  student_profiles {
    uuid id PK
    uuid user_id FK
    varchar student_registration_number UK
    varchar department
    varchar academic_year
    smallint semester
    varchar section
  }

  staff_profiles {
    uuid id PK
    uuid user_id FK
    varchar employee_id UK
    varchar department
    varchar designation
  }

  driver_profiles {
    uuid id PK
    uuid user_id FK
    varchar license_number UK
    date license_expiry_date
    numeric experience_years
    varchar employment_status
  }

  vehicles {
    uuid id PK
    varchar registration_number UK
    varchar vehicle_name
    varchar vehicle_type
    int seating_capacity
    varchar status
    date insurance_expiry_date
  }

  routes {
    uuid id PK
    varchar route_name
    varchar route_code UK
    varchar starting_point
    varchar destination
    numeric distance_km
    int estimated_duration_minutes
    boolean is_active
  }

  stops {
    uuid id PK
    varchar stop_name
    text address
    numeric latitude
    numeric longitude
  }

  route_stops {
    uuid id PK
    uuid route_id FK
    uuid stop_id FK
    int stop_sequence
    numeric distance_from_start_km
    int estimated_arrival_offset_minutes
  }

  schedules {
    uuid id PK
    varchar schedule_name
    uuid route_id FK
    uuid vehicle_id FK
    uuid driver_id FK
    time departure_time
    time estimated_arrival_time
    text_array operating_days
    date effective_from
    date effective_until
    boolean is_active
  }

  trips {
    uuid id PK
    uuid schedule_id FK
    uuid route_id FK
    uuid vehicle_id FK
    uuid driver_id FK
    date trip_date
    varchar trip_status
    int delay_minutes
  }

  trip_locations {
    bigint id PK
    uuid trip_id FK
    numeric latitude
    numeric longitude
    numeric speed
    numeric heading
    timestamptz recorded_at
  }

  vehicle_requests {
    uuid id PK
    uuid requester_id FK
    text purpose
    varchar destination
    date travel_date
    time departure_time
    time expected_return_time
    int passenger_count
    varchar request_status
    uuid reviewed_by FK
  }

  vehicle_allocations {
    uuid id PK
    uuid request_id FK
    uuid vehicle_id FK
    uuid driver_id FK
    timestamptz booking_start
    timestamptz booking_end
    varchar allocation_status
    uuid allocated_by FK
  }

  notifications {
    uuid id PK
    uuid user_id FK
    varchar title
    text message
    varchar notification_type
    varchar reference_type
    uuid reference_id
    boolean is_read
  }

  device_tokens {
    uuid id PK
    uuid user_id FK
    text device_token
    varchar platform
    boolean is_active
  }

  audit_logs {
    bigint id PK
    uuid user_id FK
    varchar action
    varchar entity_type
    varchar entity_id
    jsonb old_values
    jsonb new_values
    inet ip_address
  }
```

---

## 6. Migration Execution Instructions

Migrations live in `backend/migrations/` (`001` through `009`) and run via `node-pg-migrate`:

```text
backend/migrations/
├── 001_extensions_roles_and_users.js
├── 002_user_profiles.js
├── 003_vehicles.js
├── 004_routes_and_stops.js
├── 005_schedules_and_trips.js
├── 006_trip_locations.js
├── 007_vehicle_booking.js
├── 008_notifications_and_device_tokens.js
└── 009_audit_logs_and_indexes.js
```

Run from `backend/` (or use the matching root scripts):

```powershell
# Apply all pending migrations
npm run migrate:up

# Roll back the most recent migration (default count = 1)
npm run migrate:down

# Roll back a specific number of migrations (example: 2)
node scripts/migrate.js down 2

# Create a new blank migration file
npm run migrate:create -- add_example_column
```

Each migration runs inside a single atomic transaction (`singleTransaction: true`) and is recorded in `pgmigrations`.

---

## 7. Seed & Verification Instructions

```powershell
# Idempotently seed ADMIN, STUDENT, DRIVER, STAFF roles
npm run seed

# Run the 12-test non-destructive schema verification suite
# (tests 4-10 execute inside a rolled-back transaction)
npm run db:verify
```

> **Security:** The seed script never creates a default admin user with a hardcoded password and inserts no fake students, drivers, or vehicles.

---

## 8. Database Connection Configuration

The existing pool in [backend/src/config/database.js](../backend/src/config/database.js) reads settings from [backend/src/config/env.js](../backend/src/config/env.js) (`backend/.env`):

- Either set `DATABASE_URL`
- Or set `DB_HOST`, `DB_PORT`, `DB_NAME=ctms_db`, `DB_USER`, and `DB_PASSWORD`

The migration runner (`backend/scripts/migrate.js`), seed script (`backend/scripts/seed.js`), and verification suite (`backend/scripts/verify-schema.js`) all reuse the exact same environment validation and config.

---

## 9. Backup & Restore Commands

### Backup (Custom Compressed Format)

```powershell
pg_dump -U postgres -h localhost -p 5432 -Fc -d ctms_db -f ctms_db_backup.dump
```

### Restore

```powershell
pg_restore -U postgres -h localhost -p 5432 -d ctms_db --clean --if-exists ctms_db_backup.dump
```

### Plain SQL Backup & Restore

```powershell
pg_dump -U postgres -h localhost -p 5432 -d ctms_db -f ctms_db_backup.sql
psql -U postgres -h localhost -p 5432 -d ctms_db -f ctms_db_backup.sql
```

---

## 10. Sample SQL Queries (Testing & Inspection)

```sql
-- Insert a vehicle
INSERT INTO vehicles (registration_number, vehicle_name, vehicle_type, seating_capacity, status)
VALUES ('AP39-AB-1234', 'AITAM Bus 01', 'BUS', 50, 'AVAILABLE')
RETURNING id, registration_number, status;

-- Insert a stop and attach it to a route
INSERT INTO stops (stop_name, address, latitude, longitude)
VALUES ('Tekkali Bus Stand', 'Tekkali, AP', 18.609500, 84.234500)
RETURNING id;

-- Retrieve ordered stops for a route
SELECT rs.stop_sequence, s.stop_name, rs.distance_from_start_km, rs.estimated_arrival_offset_minutes
FROM route_stops rs
JOIN stops s ON s.id = rs.stop_id
JOIN routes r ON r.id = rs.route_id
WHERE r.route_code = 'R-01'
ORDER BY rs.stop_sequence ASC;

-- Retrieve the latest GPS location for a trip (uses idx_trip_locations_trip_latest)
SELECT trip_id, latitude, longitude, speed, heading, recorded_at
FROM trip_locations
WHERE trip_id = '<TRIP_UUID>'
ORDER BY recorded_at DESC, id DESC
LIMIT 1;
```

---

## 11. Common PostgreSQL Troubleshooting

| Error / Symptom | Fix |
| --- | --- |
| `database "ctms_db" does not exist` | Run `CREATE DATABASE ctms_db;` in `psql` or start `docker compose up -d`. |
| `extension "btree_gist" is not available` | Ensure PostgreSQL contrib extensions are installed (included by default in official PostgreSQL 15/16 installers and `postgres:16-alpine`). |
| `password authentication failed for user "postgres"` | Update `DB_PASSWORD` in `backend/.env` to match your local PostgreSQL instance. |
| `exclusion constraint violation (23P01)` | Expected when an overlapping `RESERVED`/`CONFIRMED` booking exists for the same vehicle or driver. Check existing allocations for that time window. |
| `permission denied for schema public` | On PostgreSQL 15+, grant `USAGE, CREATE` on schema `public` to the migration user (or run migrations as database owner). |
| `ECONNREFUSED 127.0.0.1:5432` | Confirm the PostgreSQL Windows service (`postgresql-x64-*`) or Docker container is running. |
