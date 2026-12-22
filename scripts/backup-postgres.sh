#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-ctms_db}"
DB_USER="${DB_USER:-postgres}"

mkdir -p "${BACKUP_DIR}"
TIMESTAMP="$(date -u +%Y%m%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR}/ctms_db_${TIMESTAMP}.dump"

echo "Creating PostgreSQL backup: ${OUT_FILE}"
if [[ -n "${DATABASE_URL:-}" ]]; then
  pg_dump "${DATABASE_URL}" -Fc -f "${OUT_FILE}"
else
  PGPASSWORD="${DB_PASSWORD:-}" pg_dump -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -Fc -d "${DB_NAME}" -f "${OUT_FILE}"
fi

if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "${OUT_FILE}"
fi

find "${BACKUP_DIR}" -name "ctms_db_*.dump" -type f -mtime +"${RETENTION_DAYS}" -delete
echo "Backup and retention pruning completed."
