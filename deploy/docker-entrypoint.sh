#!/bin/sh
set -eu

if [ "${SYNC_INDEXES_ON_START:-true}" = "true" ]; then
  echo "[bizzlab-tenant] Synchronizing MongoDB indexes..."
  node /app/server/scripts/create-indexes.js
fi

echo "[bizzlab-tenant] Starting BizzLab Tenant production server..."
exec node /app/server/dist/server.js
