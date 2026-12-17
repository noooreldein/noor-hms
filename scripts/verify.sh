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

# Migrations read DIRECT_URL (a pooled host cannot run them); locally the two are
# the same database.
export DIRECT_URL="${DIRECT_URL:-$DATABASE_URL}"

# The app and the harness must agree on these three, and none of them has a
# default in the code: without them the reminder job refuses to run and the
# webhook cannot be checked. Generated per run so a stray value in a shell
# cannot make a check pass for the wrong reason.
export WA_META_VERIFY_TOKEN="${WA_META_VERIFY_TOKEN:-verify-$(date +%s)-$RANDOM}"
export WA_META_APP_SECRET="${WA_META_APP_SECRET:-secret-$(date +%s)-$RANDOM}"
export CRON_SECRET="${CRON_SECRET:-cron-$(date +%s)-$RANDOM}"

echo "== 1/5  migrate deploy (the migrations, from zero)"
npx prisma migrate deploy

echo "== 2/6  edition copies leave the tree clean"
bash scripts/check-edition-clean.sh

echo "== 3/6  typecheck"
npx tsc --noEmit

echo "== 4/6  unit + database tests"
npx vitest run

echo "== 5/6  production build"
npm run build

echo "== 6/6  HTTP harness"
# The tests in step 4 create clinics in this database, and the harness registers the first clinic — so
# on a database the tests have touched it is told «النظام مفعل بالفعل» and fails for the wrong reason.
# Reset first: the harness gets the empty install it is written against.
npx prisma migrate reset --force --skip-seed --skip-generate > /dev/null
npm run start -- -p "$PORT" > /tmp/noor-verify-server.log 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
for _ in $(seq 1 90); do
  if curl -sf "http://127.0.0.1:$PORT/login" > /dev/null; then break; fi
  sleep 1
done
HARNESS_BASE_URL="http://127.0.0.1:$PORT" node scripts/harness.mjs

# The lab edition's two print doors, checked where the app and a database are actually up: print one
# released order through the lab's screen and through the doctor's portal, and compare the words that
# come back out of the two PDFs. A difference is a defect, not a tolerance — two doors to one report
# must not be two documents. It skips when there is no released order to print (a clinic database has
# none) and DOORS_STRICT makes that skip a failure wherever the lab edition is what is being verified.
if [ "${NEXT_PUBLIC_EDITION:-clinic}" = "lab" ]; then
  echo "== 7/7  the two print doors produce the same document"
  DOORS_STRICT=1 DOORS_BASE_URL="http://127.0.0.1:$PORT" node scripts/check-doors.mjs
fi
echo "== all checks passed"
