#!/usr/bin/env bash
#
# Prepare each edition and prove the working tree stays clean.
#
# The edition's exclusive files live in src/editions/<edition>/src/ and the prepare step copies them
# into place, so a prepare must never change a tracked file. It did once: the copies were tracked, and
# the lab prepare deleted the clinic's files, leaving seven deletions one `git add -A` away from the
# branch. Then the ignore list matched nothing because gitignore reads `[id]` as a character class.
#
#   bash scripts/check-edition-clean.sh
#
# Exits non-zero on the first edition whose prepare leaves a tracked change behind, and says which.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

dirty() { git status --porcelain --untracked-files=no; }

before="$(dirty)"
if [ -n "$before" ]; then
  echo "refusing to check: the tree already has tracked changes"
  echo "$before"
  exit 1
fi

for edition in lab clinic; do
  node scripts/edition.mjs prepare "$edition" >/dev/null
  after="$(dirty)"
  if [ -n "$after" ]; then
    echo "prepare $edition changed tracked files:"
    echo "$after"
    exit 1
  fi
  echo "prepare $edition: tree clean"
done

node scripts/edition.mjs prepare lab >/dev/null
echo "edition copies are build output; both prepares leave the tree clean"
