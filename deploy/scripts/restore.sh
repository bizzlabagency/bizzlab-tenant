#!/usr/bin/env bash
# ==============================================================================
# BizzLab Tenant — Guided Production Restore (MongoDB + Encrypted PII Vault)
#
# Penggunaan:
#   ./deploy/scripts/restore.sh ./backups/20270102T023000Z --confirm
# ==============================================================================
set -euo pipefail

BACKUP_DIR="${1:-}"
CONFIRM="${2:-}"
MONGO_CONTAINER="${MONGO_CONTAINER:-bizzlab-tenant-mongo}"
APP_CONTAINER="${APP_CONTAINER:-bizzlab-tenant-app}"
DB_NAME="${DB_NAME:-bizzlab_tenant}"

if [ -z "${BACKUP_DIR}" ] || [ ! -d "${BACKUP_DIR}" ]; then
  echo "Penggunaan: $0 <folder_backup> --confirm" >&2
  exit 1
fi

if [ "${CONFIRM}" != "--confirm" ]; then
  echo "[SAFETY GUARD] Restore akan MENIMPA database '${DB_NAME}' dan storage privat."
  echo "Tambahkan flag --confirm untuk mengeksekusi:"
  echo "  $0 ${BACKUP_DIR} --confirm"
  exit 1
fi

echo "[1/4] Memverifikasi checksum SHA-256..."
(
  cd "${BACKUP_DIR}"
  sha256sum -c SHA256SUMS.txt
)

echo "[2/4] Memulihkan MongoDB database '${DB_NAME}'..."
docker exec -i "${MONGO_CONTAINER}" \
  mongorestore --archive --gzip --drop \
  < "${BACKUP_DIR}/mongodb-${DB_NAME}.archive.gz"

echo "[3/4] Memulihkan storage privat dokumen terenkripsi..."
docker exec -i "${APP_CONTAINER}" \
  tar -xzf - -C /app/storage \
  < "${BACKUP_DIR}/pii-storage-private.tar.gz"

echo "[4/4] Menyinkronkan ulang indeks MongoDB..."
docker exec "${APP_CONTAINER}" node /app/server/scripts/create-indexes.js

echo "[OK] Restore BizzLab Tenant selesai. Pastikan PII_ENCRYPTION_KEY sama dengan saat backup dibuat!"
