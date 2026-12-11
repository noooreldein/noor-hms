#!/usr/bin/env bash
# One command to stand up a licensed copy of Madar HMS:
#   ./deploy/provision.sh MH-XXXX-XXXX-XXXX
set -euo pipefail
cd "$(dirname "$0")"

CODE="${1:-}"
if [ -z "$CODE" ]; then
  echo "usage: $0 <LICENSE_CODE>   (e.g. MH-AZEX-YSQ8-8TXD)" >&2
  exit 1
fi

if [ ! -f .env ]; then
  cp .env.example .env
  # secrets are generated here so nobody types them by hand
  DB_PASSWORD="$(openssl rand -hex 18)"
  AUTH_SECRET="$(openssl rand -base64 48 | tr -d '\n')"
  sed -i "s|^DB_PASSWORD=.*|DB_PASSWORD=${DB_PASSWORD}|" .env
  sed -i "s|^AUTH_SECRET=.*|AUTH_SECRET=${AUTH_SECRET}|" .env
  echo "created deploy/.env with fresh secrets"
fi

# the code goes into .env so the gate activates itself on first boot
if grep -q '^LICENSE_CODE=' .env; then
  sed -i "s|^LICENSE_CODE=.*|LICENSE_CODE=${CODE}|" .env
else
  echo "LICENSE_CODE=${CODE}" >> .env
fi

docker compose up -d --build
echo
echo "Madar HMS is starting. Open http://<server-ip>/ and the gate activates itself with ${CODE}."
echo "Logs: docker compose logs -f gate"
