# AITAM CTMS — Production Deployment Checklist

Use this checklist before promoting the **AITAM College Transportation Management System (CTMS)** to production.

---

## 1. Environment & Secrets Security

- [ ] `NODE_ENV=production` set in `backend/.env` (startup fails intentionally on missing/weak secrets).
- [ ] Strong, distinct, randomly generated secrets (>= 32 chars) configured for `JWT_ACCESS_SECRET` and `PASS_TOKEN_SECRET`.
- [ ] `COOKIE_SECURE=true` and appropriate `COOKIE_SAME_SITE` configured for HTTPS deployment.
- [ ] `DB_SSL=true` enabled for PostgreSQL connections over non-local/managed networks.
- [ ] `FRONTEND_URL` in `backend/.env` set to explicit production HTTPS origin(s) (no `*`, no `http://localhost`).
- [ ] Confirmed zero server secrets (`JWT_ACCESS_SECRET`, `PASS_TOKEN_SECRET`, `DATABASE_URL`, `FCM_SERVER_KEY`) appear in `frontend/.env` or `frontend/dist`.
- [ ] `VITE_API_BASE_URL` in `frontend/.env` points to the public HTTPS `/api` endpoint before building `frontend/dist`.

## 2. Database & Migrations

- [ ] PostgreSQL user follows least-privilege principle (no unnecessary superuser grant for runtime app).
- [ ] TLS/SSL enabled for PostgreSQL connections if database runs on a separate host.
- [ ] Ran `npm run migrate:up` against production database (`001` through `018` applied cleanly).
- [ ] Confirmed `GET /api/health/ready` returns HTTP `200` with database & migration checks healthy.
- [ ] Automated daily `pg_dump` schedule configured via `scripts/backup-postgres.sh` or `scripts/backup-postgres.ps1` with off-server encrypted storage and `BACKUP_RETENTION_DAYS` enforced.
- [ ] Completed and documented at least one test restore using `pg_restore` against a non-production database.

## 3. Reverse Proxy, HTTPS & Socket.IO

- [ ] HTTPS/TLS certificate active and HTTP traffic redirected to HTTPS (required for browser Geolocation GPS tracking, secure cookies, and PWA Service Worker registration).
- [ ] Reverse proxy forwards `X-Forwarded-For`, `X-Forwarded-Proto`, and `X-Request-Id` headers.
- [ ] Reverse proxy passes WebSocket `Upgrade` and `Connection: upgrade` headers for `/socket.io/*`.
- [ ] SPA fallback configured on frontend static host so all client routes (`/admin/*`, `/student/*`, `/staff/*`, `/driver/*`) resolve to `index.html`.

## 4. Third-Party Integrations

- [ ] **Google Maps**: Browser key (`VITE_GOOGLE_MAPS_API_KEY`) restricted by HTTP referrer to production domain; server key (`GOOGLE_MAPS_API_KEY`) restricted by server IP.
- [ ] **Firebase Cloud Messaging**: `FCM_SERVER_KEY` configured in backend environment and verified with a test notification.
- [ ] **SMTP Mailer**: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` configured for password resets and account verification emails (if enabled).

## 5. Application & PWA Verification

- [ ] Ran `npm run security:unit` and `npm run security:verify` against dedicated test database (`NODE_ENV=test`) with zero failures.
- [ ] Ran `npm run build:frontend` with zero build errors.
- [ ] Verified `manifest.json` (`theme_color: #12366B`) and Service Worker installability on HTTPS desktop & mobile browsers.
- [ ] Confirmed `/api/*` requests bypass Service Worker caching (`NetworkOnly`).
- [ ] Seeded or created initial super-admin account securely and changed any default development credentials.
- [ ] Verified `/admin/system/settings` institutional defaults (college name, academic year, GPS stale threshold, pass validity).

## 6. Post-Deployment Smoke Checks

- [ ] `GET /api/health` and `GET /api/health/ready` return `200 OK`.
- [ ] Admin login succeeds, audit log records `LOGIN_SUCCESS`, and `/admin/analytics` loads real DB counts.
- [ ] Student/Staff transport application submit -> Admin approval -> QR pass generation & `/admin/transport-passes/verify` pass.
- [ ] Driver login on mobile device over HTTPS can start trip tracking, send genuine GPS updates, and record QR/manual passenger attendance.
- [ ] Admin report export (`/admin/reports`) downloads CSV, XLSX, and PDF cleanly without formula injection or leaked credentials.
