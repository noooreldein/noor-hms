#!/usr/bin/env bash
#
# Verify a checkout the way every stage was verified: the migrations from zero
# on a clean database, the type checker, the unit tests (including the ones that
# need a real Postgres), the production build, and then the HTTP harness against
# the built app.
#
#   createdb noor_verify
#   DATABASE_URL=postgresql://…/noor_verify AUTH_SECRET=$(openssl rand -base64 48) bash scripts/verify.sh
#
# The harness registers the first clinic, so point DATABASE_URL at a scratch
# database, not at the clinic's real one.
set -euo pipefail
: "${DATABASE_URL:?set DATABASE_URL to a scratch database}"
: "${AUTH_SECRET:?set AUTH_SECRET (32+ characters)}"
PORT="${PORT:-3100}"

echo "== 1/5  migrate deploy (the migrations, from zero)"
npx prisma migrate deploy

echo "== 2/5  typecheck"
npx tsc --noEmit

echo "== 3/5  unit + database tests"
npx vitest run

echo "== 4/5  production build"
npm run build

echo "== 5/5  HTTP harness"
npm run start -- -p "$PORT" > /tmp/noor-verify-server.log 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
for _ in $(seq 1 90); do
  if curl -sf "http://127.0.0.1:$PORT/login" > /dev/null; then break; fi
  sleep 1
done
HARNESS_BASE_URL="http://127.0.0.1:$PORT" node scripts/harness.mjs
echo "== all checks passed"
