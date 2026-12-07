#!/usr/bin/env bash
# Daily backup for Noor HMS.
# Attachments are stored inside the database, so one pg_dump covers the whole system.
# Usage: DATABASE_URL=... ./scripts/backup.sh   (see docs/BACKUP.md)
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL must be set (session pooler URI, port 5432)}"
BACKUP_DIR="${BACKUP_DIR:-/srv/noor/backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"

mkdir -p "$BACKUP_DIR"
STAMP="$(date +%F)"
OUT="$BACKUP_DIR/noor-hms-$STAMP.dump"

pg_dump "$DATABASE_URL" \
  --format=custom --compress=9 --no-owner --no-privileges \
  --file="$OUT"

# A dump that cannot be listed cannot be restored.
pg_restore --list "$OUT" > /dev/null

echo "[backup] ok $OUT ($(du -h "$OUT" | cut -f1))"
find "$BACKUP_DIR" -name 'noor-hms-*.dump' -mtime +"$KEEP_DAYS" -delete
