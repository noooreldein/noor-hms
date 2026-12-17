#!/usr/bin/env bash
#
# Verify a checkout the way every stage was verified, one edition at a time: the edition prepared from
# its own schema, the migrations from zero on a clean database, the type checker, the unit tests
# (including the ones that need a real Postgres), the production build, and then the checks that need a
# running app.
#
#   createdb noor_verify_clinic
#   DATABASE_URL=postgresql://…/noor_verify_clinic AUTH_SECRET=$(openssl rand -base64 48) bash scripts/verify.sh clinic
#
#   createdb noor_verify_lab
#   DATABASE_URL=postgresql://…/noor_verify_lab AUTH_SECRET=$(openssl rand -base64 48) bash scripts/verify.sh lab
#
# The edition is the argument (or EDITION, or clinic by default). It decides three things and nothing
# else forks: which schema migrates, which edition's files are prepared, and which app-level checks run
# at the end — the clinic harness registers the first clinic, so it belongs to the clinic; the lab's
# print doors and its approved report belong to the lab.
#
# The harness registers the first clinic, so point DATABASE_URL at a scratch database, not at the
# clinic's real one. The lab run seeds prisma/seed-lab.mjs, so it does not touch a real lab either.
set -euo pipefail
EDITION="${1:-${EDITION:-clinic}}"
case "$EDITION" in
  clinic|lab) ;;
  *) echo "verify: unknown edition \"$EDITION\" (clinic|lab)" >&2; exit 2 ;;
esac
export NEXT_PUBLIC_EDITION="$EDITION"
export NOOR_EDITION="$EDITION"
: "${DATABASE_URL:?set DATABASE_URL to a scratch database}"
: "${AUTH_SECRET:?set AUTH_SECRET (32+ characters)}"
PORT="${PORT:-3100}"
SCHEMA="prisma/schema.prisma"
[ "$EDITION" = "lab" ] && SCHEMA="prisma-lab/schema.prisma"

# Migrations read DIRECT_URL (a pooled host cannot run them); locally the two are the same database.
export DIRECT_URL="${DIRECT_URL:-$DATABASE_URL}"

# The app and the harness must agree on these three, and none of them has a
# default in the code: without them the reminder job refuses to run and the
# webhook cannot be checked. Generated per run so a stray value in a shell
# cannot make a check pass for the wrong reason.
export WA_META_VERIFY_TOKEN="${WA_META_VERIFY_TOKEN:-verify-$(date +%s)-$RANDOM}"
export WA_META_APP_SECRET="${WA_META_APP_SECRET:-secret-$(date +%s)-$RANDOM}"
export CRON_SECRET="${CRON_SECRET:-cron-$(date +%s)-$RANDOM}"

# A gate whose result depends on what ran before it is not a gate. Three failures in a row came from
# leftovers rather than from the product: a harness older than a route, a purchase posted without the
# expiry the route requires, and a .next describing the previous edition's tree — which tsc reported as
# «Cannot find module …/pharmacy/page.js», a type error that was really an artefact. So every run starts
# from the same state: no build output, and no generated schema for either edition. `prepare` then
# removes the edition copies it recorded and materialises this one.
echo "== 0/7  a known starting point"
rm -rf .next prisma-lab prisma-clinic

echo "== 1/7  prepare the $EDITION edition"
node scripts/edition.mjs prepare "$EDITION"

echo "== 2/7  migrate deploy from zero ($SCHEMA)"
npx prisma migrate deploy --schema "$SCHEMA"

echo "== 3/7  edition copies leave the tree clean"
bash scripts/check-edition-clean.sh

echo "== 4/7  typecheck"
npx tsc --noEmit

echo "== 5/7  unit + database tests"
# The full result goes to .vitest-report.json (gitignored) so a failure can be read back with
# `node scripts/last-test-failure.mjs` instead of being remembered: which test, and what it said.
npx vitest run --reporter=default --reporter=json --outputFile.json=.vitest-report.json \
  || { node scripts/last-test-failure.mjs; exit 1; }

echo "== 6/7  production build"
npm run build

# The tests in step 5 create clinics in this database, so the app-level checks get a database reset from
# the migrations first: the clinic harness must see an empty install, and the lab checks must see the
# seed rather than the tests' leftovers.
npx prisma migrate reset --force --skip-seed --skip-generate --schema "$SCHEMA" > /dev/null
if [ "$EDITION" = "lab" ]; then
  node prisma/seed-lab.mjs > /dev/null
fi

npm run start -- -p "$PORT" > /tmp/noor-verify-$EDITION.log 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
for _ in $(seq 1 90); do
  if curl -sf "http://127.0.0.1:$PORT/login" > /dev/null; then break; fi
  sleep 1
done

if [ "$EDITION" = "lab" ]; then
  echo "== 7/11  the two print doors produce the same document"
  DOORS_STRICT=1 DOORS_BASE_URL="http://127.0.0.1:$PORT" node scripts/check-doors.mjs
  echo "== 8/11  the printed report is still the approved one"
  DOORS_STRICT=1 DOORS_BASE_URL="http://127.0.0.1:$PORT" node scripts/check-report-golden.mjs
  echo "== 9/11  nobody sees anyone else's"
  DOORS_STRICT=1 DOORS_BASE_URL="http://127.0.0.1:$PORT" node scripts/check-isolation.mjs
  echo "== 10/11  one total, in whole piastres, from the order to the paper"
  DOORS_STRICT=1 DOORS_BASE_URL="http://127.0.0.1:$PORT" node scripts/check-money.mjs
  echo "== 11/11  nothing goes out unreleased"
  DOORS_STRICT=1 DOORS_BASE_URL="http://127.0.0.1:$PORT" node scripts/check-unreleased.mjs
else
  echo "== 7/7  HTTP harness"
  HARNESS_BASE_URL="http://127.0.0.1:$PORT" node scripts/harness.mjs
fi
echo "== all checks passed ($EDITION)"
