#!/usr/bin/env bash
#
# Build a proof database from zero: drop it, create it, and apply every
# migration of the chosen edition in order with psql.
#
#   scripts/proof-db.sh lab_proof lab
#   scripts/proof-db.sh clinic_proof clinic
#
# Why psql and not `prisma migrate deploy`: the lab migrations are materialised
# from the clinic schema by `scripts/edition.mjs prepare`, and deploy refuses a
# baseline that collides with objects an earlier prepare already created
# ("type Role already exists"). psql applies the same SQL files in the same
# order and says what actually happened.
#
# This exists because a proof database was once hand-migrated and drifted: it
# was missing the file-number migration, and twelve clinic test files failed
# with "The column Patient.fileNo does not exist" until someone ran psql by
# hand. A proof database is built by a script, never by memory.
set -euo pipefail

DB="${1:?usage: scripts/proof-db.sh <database> [lab|clinic]}"
EDITION="${2:-clinic}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PGHOST="${PGHOST:-127.0.0.1}"
PGPORT="${PGPORT:-5433}"
PGUSER="${PGUSER:-postgres}"
export PGPASSWORD="${PGPASSWORD:-postgres}"

psql() { command psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -v ON_ERROR_STOP=1 "$@"; }

cd "$ROOT"
node scripts/edition.mjs prepare "$EDITION" >/dev/null
MIGRATIONS="prisma/migrations"
[ "$EDITION" = "lab" ] && MIGRATIONS="prisma-lab/migrations"

echo "== $DB ($EDITION): drop and create"
psql -d postgres -c "DROP DATABASE IF EXISTS \"$DB\"" >/dev/null
psql -d postgres -c "CREATE DATABASE \"$DB\"" >/dev/null

for dir in "$MIGRATIONS"/*/; do
  file="$dir/migration.sql"
  [ -f "$file" ] || continue
  echo "   $(basename "$dir")"
  psql -d "$DB" -q -f "$file" >/dev/null
done

echo "== $DB ready"
