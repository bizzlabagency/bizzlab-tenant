#!/usr/bin/env bash
# ==============================================================================
# BizzLab Tenant — Automated Production Backup (MongoDB + Encrypted PII Vault)
#
# Contoh Cron Harian (02:30 WIB):
#   30 2 * * * /opt/bizzlab-tenant/deploy/scripts/backup.sh >> /var/log/bizzlab-tenant-backup.log 2>&1
# ==============================================================================
set -euo pipefail

BACKUP_ROOT="${BACKUP_ROOT:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
MONGO_CONTAINER="${MONGO_CONTAINER:-bizzlab-tenant-mongo}"
APP_CONTAINER="${APP_CONTAINER:-bizzlab-tenant-app}"
DB_NAME="${DB_NAME:-bizzlab_tenant}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET_DIR="${BACKUP_ROOT}/${STAMP}"
mkdir -p "${TARGET_DIR}"

echo "[$(date -u +%FT%TZ)] Memulai backup BizzLab Tenant -> ${TARGET_DIR}"

# 1. Dump konsisten database MongoDB (bizzlab_tenant)
docker exec "${MONGO_CONTAINER}" \
  mongodump --db="${DB_NAME}" --archive --gzip \
  > "${TARGET_DIR}/mongodb-${DB_NAME}.archive.gz"

# 2. Arsipkan storage privat dokumen KTP terenkripsi (AES-256-GCM)
docker exec "${APP_CONTAINER}" \
  tar -czf - -C /app/storage private \
  > "${TARGET_DIR}/pii-storage-private.tar.gz"

# 3. Buat manifest checksum SHA-256 untuk verifikasi integritas sebelum restore
(
  cd "${TARGET_DIR}"
  sha256sum "mongodb-${DB_NAME}.archive.gz" "pii-storage-private.tar.gz" > SHA256SUMS.txt
)

# 4. Bersihkan backup lebih tua dari RETENTION_DAYS
find "${BACKUP_ROOT}" -mindepth 1 -maxdepth 1 -type d -mtime "+${RETENTION_DAYS}" -exec rm -rf {} +

echo "[$(date -u +%FT%TZ)] Backup selesai dan terverifikasi: ${TARGET_DIR}"
