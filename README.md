# AITAM College Transportation Management System (CTMS)

A full-stack, role-based Progressive Web App (PWA) for managing college bus fleet operations, driver rosters, routes and stops, schedules and trips, student/staff transportation registrations, digital QR transport passes, real-time Socket.IO GPS tracking, push/in-app notifications, passenger boarding attendance, analytics, and centralized administrative reporting for **Aditya Institute of Technology and Management (AITAM)**.

---

## 1. Project Overview

AITAM CTMS unifies campus transportation operations across four roles (**Admin**, **Student**, **Staff**, **Driver**):

- **Fleet & Operations**: Vehicle registry, maintenance logs, driver license/availability management, ordered route stop sequences, schedule conflict detection, and trip lifecycle management.
- **Registrations & Passes**: Multi-section transport application workflow (`DRAFT` -> `SUBMITTED` -> `UNDER_REVIEW` -> `APPROVED` / `REJECTED` / `WAITLISTED` / `CANCELLED`), transaction-safe seat capacity allocation, digital transport passes with HMAC-signed verification tokens and QR codes, route/stop change requests, and renewals.
- **Live GPS Tracking & Attendance**: Driver Geolocation sharing over Socket.IO with stale-data detection, ETA calculation, QR/manual boarding and drop-off attendance tracking, missed pickup checks, operational issue reporting, and system announcements.
- **Admin Control Panel & Analytics**: User status management, centralized RBAC role matrix, PostgreSQL-backed system settings, append-only audit logs with request correlation IDs, health/readiness probes, backup tracking ledger, Recharts analytics dashboards, and CSV/XLSX/PDF report exports.

---

## 2. Technology Stack

- **Frontend**: React 18, Vite 6, React Router DOM, Axios, Lucide React, Recharts, Socket.IO Client, `vite-plugin-pwa`
- **Backend**: Node.js (`>= 18.18.0`), Express.js, Socket.IO, Helmet, CORS, `express-rate-limit`, `express-validator`, `bcrypt`, `jsonwebtoken`, `cookie-parser`, `nodemailer`
- **Database**: PostgreSQL with `pg` and `node-pg-migrate` (`001`–`018`)
- **Maps & Push Notifications**: Google Maps JavaScript API, Firebase Cloud Messaging (FCM)
- **Design Palette**: Institutional Navy (`#12366B`), Primary Blue (`#1677F2`), Surface Light (`#F5F7FB`), White Cards (`#FFFFFF`)

---

## 3. Project Folder Structure

```text
CTMS/
├── package.json                        # Root scripts across frontend & backend
├── README.md                           # Project & deployment documentation
├── DEPLOYMENT_CHECKLIST.md             # Production launch & verification checklist
├── scripts/
│   ├── backup-postgres.ps1             # Windows PostgreSQL custom-format backup script
│   └── backup-postgres.sh              # Linux/macOS PostgreSQL custom-format backup script
├── database/
│   └── README.md                       # Base relational schema reference (Prompts 1–2)
├── backend/
│   ├── package.json
│   ├── .env.example
│   ├── migrations/                     # 001 through 018 database migrations
│   ├── src/
│   │   ├── app.js                      # Express app, correlation IDs, helmet, CORS, routes
│   │   ├── server.js                   # HTTP + Socket.IO server startup & graceful shutdown
│   │   ├── config/                     # env validation, PostgreSQL pool, Socket.IO server
│   │   ├── controllers/                # Route handlers (auth, fleet, transport, tracking, operations, system)
│   │   ├── middleware/                 # Auth, RBAC, correlation IDs, rate limiting, error handling
│   │   ├── routes/                     # REST endpoints mounted under /api
│   │   ├── services/                   # Business logic, transactions, analytics, exports, audit logs
│   │   ├── utils/                      # Pass/QR token generation, CSV/XLSX/PDF export formatters
│   │   └── validators/                 # Input validation rules
│   └── tests/                          # Unit & integration verification suites
└── frontend/
    ├── package.json
    ├── .env.example
    ├── vite.config.js                  # Vite + VitePWA configuration
    ├── public/manifest.json            # PWA manifest & icons
    ├── src/
    │   ├── main.jsx                    # Root mount + PWA update registration
    │   ├── App.jsx                     # Router & global update banner
    │   ├── config/navigation.js        # Role-based sidebar & navigation links
    │   ├── context/                    # Auth & UI state contexts
    │   ├── routes/AppRoutes.jsx        # Role-protected route tree
    │   ├── services/                   # Axios API clients & Socket.IO client service
    │   ├── hooks/                      # GPS tracking hook & custom UI hooks
    │   ├── components/                 # Shared layout, maps, notification bell, PWA banner
    │   └── pages/                      # Admin, Student, Staff, and Driver views
    └── tests/                          # Frontend UI & route tests
```

---

## 4. Prerequisites

- **Node.js**: `>= 18.18.0` and `npm`
- **PostgreSQL**: `14+` recommended (with `pg_dump` / `pg_restore` CLI tools in `PATH` for backups)
- **Google Maps API Key** (optional for live map tiles/directions; fallback UI renders cleanly if unset)
- **Firebase Cloud Messaging Credentials** (optional for browser/mobile push; in-app PostgreSQL notifications remain active if unset)
- **SMTP Server Credentials** (optional for transactional emails such as password resets)

---

## 5. Installation Instructions

From the project root (`CTMS/`):

```bash
npm run install:all
```

This installs root dependencies (`concurrently`), `backend/` dependencies, and `frontend/` dependencies.

---

## 6. Environment Variable Configuration

Copy the example environment files and populate secrets locally (never commit `.env` files):

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

### Backend (`backend/.env.example`)

| Variable | Description |
| --- | --- |
| `PORT` | Backend HTTP port (default `5000`) |
| `NODE_ENV` | `development`, `test`, or `production` |
| `DATABASE_URL` | Full PostgreSQL connection string (used if provided, otherwise discrete `DB_*` vars are used) |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | PostgreSQL connection parameters (`DB_PASSWORD` required and strong in production) |
| `DB_SSL`, `DB_SSL_REJECT_UNAUTHORIZED` | Enable TLS for managed PostgreSQL connections in production (`true`/`false`) |
| `JWT_ACCESS_SECRET` | Secret (>=32 random chars, non-default in prod) to sign/verify JWT access tokens (refresh tokens are opaque rotated tokens stored hashed in `refresh_tokens`) |
| `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | Token lifetimes (validated duration strings such as `15m`, `7d`) |
| `BCRYPT_SALT_ROUNDS` | Cost factor for bcrypt password hashing (10–15, default `12`) |
| `FRONTEND_URL` | Explicit comma-separated allowed CORS origins (HTTPS required in production; `*` and `localhost` rejected when `NODE_ENV=production`) |
| `COOKIE_SECURE`, `COOKIE_SAME_SITE` | Cookie flags (`COOKIE_SECURE=true` enforced in production over HTTPS) |
| `REQUIRE_EMAIL_VERIFICATION` | Toggle email verification enforcement (`true`/`false`, defaults `true` in production) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Outgoing mail configuration |
| `GOOGLE_MAPS_API_KEY` | Server-side Google Maps key for distance/ETA requests |
| `PASS_TOKEN_SECRET` | Dedicated secret (>=32 random chars, distinct from `JWT_ACCESS_SECRET` in production) for pass verification token encryption |
| `FCM_SERVER_KEY` | Firebase Cloud Messaging server key / credential |

### Frontend (`frontend/.env.example`)

| Variable | Description |
| --- | --- |
| `VITE_API_BASE_URL` | Backend API base URL (e.g., `http://localhost:5000/api`) |
| `VITE_GOOGLE_MAPS_API_KEY` | Browser-restricted Google Maps JavaScript API key |

> **Security Note**: Never place `JWT_ACCESS_SECRET`, `PASS_TOKEN_SECRET`, `DATABASE_URL`, or `FCM_SERVER_KEY` inside `frontend/.env`.

---

## 7. Database Setup

1. Ensure PostgreSQL is running and create the target database and user:
   ```sql
   CREATE DATABASE ctms_db;
   ```
2. Configure `DATABASE_URL` or `DB_HOST`/`DB_PORT`/`DB_NAME`/`DB_USER`/`DB_PASSWORD` in `backend/.env`.
3. Optionally seed initial development records (only in non-production environments):
   ```bash
   npm run seed
   ```

---

## 8. Database Migration Commands

Schema evolution is managed via `node-pg-migrate` (`backend/migrations/001_*` through `018_*`):

```bash
# Apply all pending migrations
npm run migrate:up

# Roll back the most recent migration
npm run migrate:down
```

Verify schema readiness after migration via `npm run db:verify` or `GET /api/health/ready`.

---

## 9. Development Startup Commands

Run both backend (Express + Socket.IO) and frontend (Vite dev server) concurrently:

```bash
npm run dev
```

Or start each service individually:

```bash
npm run dev:backend
npm run dev:frontend
```

---

## 10. Production Build Commands

Build the static frontend bundle and run the Node.js production server:

```bash
# Compile React + VitePWA bundle into frontend/dist
npm run build:frontend

# Optional local preview of built frontend
npm run preview:frontend

# Start Express + Socket.IO production server
npm run start:backend
```

---

## 11. Testing Commands

Run unit and integration suites from the repository root:

```bash
# Database & Auth verification
npm run db:verify
npm run auth:verify

# Transport registration & passes (Prompt 9)
npm run transport:unit
npm run transport:verify

# Live GPS tracking & ETA (Prompt 10)
npm run tracking:unit
npm run tracking:verify

# Notifications, attendance & operations (Prompt 11)
npm run operations:verify

# Export formatters & System integration (Prompt 12)
npm run system:unit
npm run system:verify

# Security hardening unit & integration tests (Phase 1)
npm run security:unit
npm run security:verify
```

Frontend module/UI checks in `frontend/tests/` (`transportUi.test.mjs`, `trackingUi.test.mjs`, `operationsUi.test.mjs`, `systemUi.test.mjs`) can be executed with `node --test`:

```bash
node --test frontend/tests/*.test.mjs
```

> Use a dedicated test database (`NODE_ENV=test`) when running integration verification scripts.

---

## 12. API Overview

All application endpoints live under `/api`:

- **Health & Readiness**: `GET /api`, `GET /api/health`, `GET /api/health/ready`
- **Authentication**: `/api/auth/*` (login, refresh rotation, logout, password reset, profile)
- **Fleet & Scheduling**: `/api/vehicles/*`, `/api/drivers/*`, `/api/driver/*`, `/api/routes/*`, `/api/schedules/*`, `/api/student/schedules/*`, `/api/staff/schedules/*`, `/api/driver/schedules/*`
- **Applications, Passes & Renewals**: `/api/transport-applications/*`, `/api/admin/transport-applications/*`, `/api/passengers/me`, `/api/admin/passengers/*`, `/api/transport-passes/*`, `/api/admin/transport-passes/*`, `/api/transport-change-requests/*`, `/api/admin/transport-change-requests/*`, `/api/transport-renewals/me`
- **Live GPS Tracking**: `/api/tracking/trips/:tripId/{start,location,pause,resume,stop}`, `/api/tracking/admin/live`, `/api/tracking/trips/:tripId{/history,/eta}`, `/api/tracking/my-transport*`, `/api/tracking/settings`
- **Notifications, Attendance & Issues**: `/api/notifications/*`, `/api/admin/announcements/*`, `/api/driver/trips/:tripId/attendance*`, `/api/driver/trips/:tripId/issues`, `/api/admin/attendance*`, `/api/admin/operational-issues*`, `/api/student/attendance/me`, `/api/staff/attendance/me`
- **Admin Control Panel, Analytics & Reports**:
  - `GET /api/admin/system/users`, `GET /api/admin/system/users/:id`, `PATCH /api/admin/system/users/:id/status`, `POST /api/admin/system/users/:id/reset-password`
  - `GET /api/admin/system/roles`
  - `GET /api/admin/system/settings`, `PUT /api/admin/system/settings`
  - `GET /api/admin/system/notifications`
  - `GET /api/admin/system/audit-logs`
  - `GET /api/admin/system/health`
  - `GET /api/admin/system/backups`, `POST /api/admin/system/backups`, `PATCH /api/admin/system/backups/:id/verify`
  - `GET /api/admin/analytics`
  - `GET /api/admin/reports`, `GET /api/admin/reports/export` (`format=csv|xlsx|pdf`)

---

## 13. Role and Permission Overview

Every endpoint enforces JWT authentication (`authenticate`) and backend role checks (`authorizeRoles`) plus object ownership validation:

- **ADMIN**: Full system administration, fleet/route/schedule management, application approval/capacity allocation, pass revocation/verification, live fleet map, announcements, audit logs, settings, analytics, and report exports. Safeguards prevent admins from suspending or stripping their own administrative access when no other active admin exists.
- **STUDENT**: Own transport applications, change requests, renewals, assigned schedules, digital QR pass, authorized trip live tracking, personal attendance, and notifications.
- **STAFF**: Staff-eligible transport applications, change requests, renewals, assigned schedules, digital QR pass, authorized trip live tracking, personal attendance, and notifications.
- **DRIVER**: Assigned schedules/trips, starting/pausing/stopping GPS location sharing for assigned active trips, recording passenger boarding/drop-off attendance & QR scan verification, and reporting trip delays/operational issues. Denied access to unrelated passenger applications or private records.

---

## 14. Google Maps Configuration

1. Enable **Maps JavaScript API** (for frontend maps) and **Directions API** / **Distance Matrix API** (if server-side routing ETA is desired) in Google Cloud Console.
2. Create an HTTP-referrer restricted browser key for `VITE_GOOGLE_MAPS_API_KEY` in `frontend/.env`.
3. Create an IP/server-restricted key for `GOOGLE_MAPS_API_KEY` in `backend/.env`.
4. ETA requests throttle/cache lookups to avoid excessive API calls and fall back cleanly to `"ETA unavailable"` when GPS or routing data is insufficient.

---

## 15. Firebase Configuration

1. Configure a Firebase project with Cloud Messaging enabled.
2. Set `FCM_SERVER_KEY` in `backend/.env`.
3. Keep all FCM server credentials exclusively on the backend. Push delivery runs non-blockingly so failed push calls never roll back trip, attendance, or pass transactions; in-app PostgreSQL notifications are stored reliably regardless of push delivery status.

---

## 16. Socket.IO Configuration

- Socket.IO shares the Node.js HTTP server (`backend/src/server.js` / `backend/src/config/socket.js`).
- Connections authenticate using the JWT access token before joining any room.
- Room memberships (`admin:tracking`, trip tracking rooms, passenger rooms) are derived on the server after validating role and trip/allocation ownership.
- When deploying behind a reverse proxy (Nginx, Caddy, AWS ALB, Cloudflare), forward `Upgrade` and `Connection: upgrade` WebSocket headers for `/socket.io/`.

---

## 17. PWA Installation Instructions

- The frontend configures `vite-plugin-pwa` in `frontend/vite.config.js` with `frontend/public/manifest.json` (`#12366B` theme, `#F5F7FB` background).
- **Network Safety**: API requests matching `/api/` use `NetworkOnly` caching so private passenger, token, and live GPS responses are never cached in Service Worker storage.
- **Installation**: Visit the deployed HTTPS origin on Chrome, Edge, Android, or iOS Safari ("Add to Home Screen").
- **Updates**: When a new service worker build is deployed, `PwaUpdateBanner.jsx` displays a prompt to reload cleanly. Live GPS tracking and push notifications require active network connectivity and device permissions.

---

## 18. Deployment Instructions

1. Provision PostgreSQL and configure production environment variables (`NODE_ENV=production`, `COOKIE_SECURE=true`, strong `JWT_ACCESS_SECRET` and `PASS_TOKEN_SECRET`, exact `FRONTEND_URL`).
2. Run database migrations: `npm run migrate:up`.
3. Build the frontend: `npm run build:frontend` and serve `frontend/dist` via CDN or reverse proxy (with SPA history fallback to `index.html`).
4. Run the backend behind a process manager (`pm2`, `systemd`, or container orchestrator) via `npm run start:backend`.
5. Terminate TLS/HTTPS at the reverse proxy and proxy `/api/*` and `/socket.io/*` (with WebSocket upgrade headers) to the backend port.
6. Verify `GET /api/health` and `GET /api/health/ready` return HTTP `200`.

---

## 19. Backup and Recovery Instructions

Automated non-destructive backup scripts are provided under `scripts/`:

- **Windows (PowerShell)**: `./scripts/backup-postgres.ps1`
- **Linux / macOS (Bash)**: `./scripts/backup-postgres.sh`

Both scripts read connection parameters (`DATABASE_URL` or `DB_*`) from environment variables, execute `pg_dump -Fc` (custom compressed format), compute a SHA-256 checksum, and prune backups older than the configured retention period (`-RetentionDays 30` in PowerShell; `RETENTION_DAYS=30` in Bash). Store backup artifacts off-server in encrypted object storage and track verification runs in `/admin/system/backups`.

### Restore Procedure

```bash
# Verify checksum first, then restore to a target recovery database:
pg_restore --clean --if-exists --no-owner --dbname="$TARGET_DATABASE_URL" path/to/ctms_backup.dump
```

Always test restores on an isolated staging database before touching production.

---

## 20. Production Security & Credential Rotation

### Security Hardening Highlights

- **Startup Guards**: When `NODE_ENV=production`, `backend/src/config/env.js` blocks startup unless `JWT_ACCESS_SECRET` (>= 32 chars, non-default), distinct `PASS_TOKEN_SECRET` (>= 32 chars), non-default `DB_PASSWORD` (or `DATABASE_URL`), explicit HTTPS `FRONTEND_URL` (no `*` or `localhost`), and `COOKIE_SECURE=true` are set.
- **Session & Account Enforcement**: `authenticate`, `loginUser`, `refreshSession`, and `authenticateSocket` enforce `account_status === 'ACTIVE'` and `is_active === TRUE`. Active WebSocket sessions check JWT expiry and enforce per-socket GPS rate limits (`60/min`).
- **Log & Error Redaction**: `backend/src/utils/logger.js` and `backend/src/services/auditService.js` redact passwords, secrets, Bearer JWTs, Postgres URIs, and token query parameters. `errorHandler.js` attaches `X-Request-Id` (`correlation_id`), maps low-level Postgres error codes (`22P02`, `23505`, `23503`), and never leaks stack traces in JSON responses.

### Rotating Exposed Credentials

Changing `.env` alone does **not** revoke leaked external keys or previously issued sessions. Rotate compromised credentials in this order:

1. **PostgreSQL Password**: `ALTER USER ctms_app WITH PASSWORD '<new-strong-password>';` update `DATABASE_URL`/`DB_PASSWORD`, and restart backend.
2. **JWT Access Secret (`JWT_ACCESS_SECRET`)**: Generate a new 48-byte hex secret (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`), update `backend/.env`, revoke all active refresh families in PostgreSQL (`UPDATE refresh_tokens SET revoked_at = NOW() WHERE revoked_at IS NULL;`), and restart backend.
3. **Pass Encryption Secret (`PASS_TOKEN_SECRET`)**: Update `PASS_TOKEN_SECRET`, then re-issue/re-encrypt affected `transport_passes` if a key compromise occurred.
4. **External Keys (`GOOGLE_MAPS_API_KEY`, `VITE_GOOGLE_MAPS_API_KEY`, `FCM_SERVER_KEY`, `SMTP_PASSWORD`)**: Generate replacement keys in Google Cloud Console, Firebase Console, and your SMTP provider, deploy updated `.env` values, rebuild `frontend/dist`, and delete old keys in provider consoles.

---

## 21. Troubleshooting Guide

- **`GET /api/health/ready` returns `503`**: Check PostgreSQL availability, `DATABASE_URL` / `DB_*` variables, and ensure `npm run migrate:up` has applied migrations (`pgmigrations` table exists).
- **401 / CORS Errors on Login**: Verify `FRONTEND_URL` in `backend/.env` matches the exact browser origin (protocol + host + port), and set `COOKIE_SECURE=false` only for plain HTTP local development (`true` for HTTPS production).
- **Socket.IO Live Tracking Not Updating**: Confirm reverse proxy forwards WebSocket `Upgrade` headers for `/socket.io/` and that the driver granted browser Geolocation permission in an active foreground tab.
- **Google Maps Shows Fallback State**: Confirm `VITE_GOOGLE_MAPS_API_KEY` is present in `frontend/.env` before running `npm run build:frontend` and referrer restrictions include your domain.
- **Push Notifications Not Arriving**: Confirm `FCM_SERVER_KEY` is configured on the backend; check `/admin/system/notifications` to inspect delivery status and invalid token cleanup.
#   C T M S  
 