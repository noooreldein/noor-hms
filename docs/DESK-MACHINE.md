# The clinic's own machine (production)

A small computer in the clinic runs everything: the database, the app and the
WhatsApp connection. It costs nothing per month, it never sleeps, and it keeps
patient records in the building. This is the production answer for a small
clinic; the hosted demo in `docs/DEPLOY-FREE.md` exists to show people the
product, not to hold their records.

## What runs on it

| Piece | What it is | Where its data lives |
| --- | --- | --- |
| PostgreSQL 16 | the only data store — patients, visits, invoices, attachments (base64 in the database) | `pgdata` volume |
| The app | Next.js production build, `next start` on port 3000 | stateless; rebuild from git |
| Caddy | HTTPS and the domain, automatic certificates | `caddy_data` volume |
| WhatsApp session | Baileys, opened by the app when the clinic connects its number | `WhatsAppSession` table **inside Postgres**, not on disk — a restart reconnects without re-scanning a QR |

Nothing else is needed: attachments are in the database, so there is no file
share to back up separately.

## Hardware

Anything with 4 GB of RAM and an SSD. A used mini PC (i3/i5, 8 GB) is ample for a
single clinic; an ARM board works too, since the app is plain Node. Put it on a
UPS — a clinic losing power mid-invoice should not lose the database — and give
it a fixed address on the clinic's network.

## Install, once

```bash
# on a fresh Ubuntu/Debian machine
sudo apt update && sudo apt install -y docker.io docker-compose-plugin git
sudo usermod -aG docker "$USER"   # then log out and back in
git clone https://github.com/noooreldein/noor-hms.git /opt/noor-hms
cd /opt/noor-hms
cp .env.example .env
```

Fill `.env`:

```bash
DATABASE_URL="postgresql://noor:CHANGE_ME@db:5432/noor?schema=public"
AUTH_SECRET="<openssl rand -base64 48>"
# optional: EMAIL_WEBHOOK_URL / EMAIL_WEBHOOK_TOKEN for verification mails
# optional: CRON_SECRET, used by the reminder job below
```

`docker-compose.yml` at the repo root brings up the three pieces:

```yaml
services:
  db:
    image: postgres:16
    restart: unless-stopped
    environment:
      POSTGRES_USER: noor
      POSTGRES_PASSWORD: CHANGE_ME
      POSTGRES_DB: noor
    volumes: ['pgdata:/var/lib/postgresql/data']
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U noor']
      interval: 10s
  app:
    build: .
    restart: unless-stopped
    depends_on:
      db: { condition: service_healthy }
    env_file: .env
    ports: ['3000:3000']
  caddy:
    image: caddy:2
    restart: unless-stopped
    depends_on: [app]
    ports: ['80:80', '443:443']
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
volumes:
  pgdata:
  caddy_data:
```

`Caddyfile`:

```
clinic.example.com {
  reverse_proxy app:3000
}
```

First start:

```bash
docker compose up -d --build
docker compose exec app npx prisma migrate deploy
```

Then open the site, create the owner account (registration closes after the first
account), fill in the clinic's details, and add the team.

## WhatsApp

Settings → واتساب التنبيهات → enter the clinic's number → **ربط الرقم** → type
the 8-character code on the phone (WhatsApp → Linked devices → Link with phone
number). The session is stored in Postgres, so restarts and updates reconnect on
their own; disconnecting from the phone's side (`LOGGED_OUT`) requires pairing
again. Full behaviour in `docs/WHATSAPP.md`.

## Reminders

The 24-hour reminder and the WhatsApp reconnect live in `/api/cron/reminders`,
which refuses to run without `CRON_SECRET`:

```bash
# crontab -e, on the clinic machine itself
*/10 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/reminders > /dev/null
```

## Backups

`docs/BACKUP.md` is the full plan; the short version is that one `pg_dump` holds
everything including attachments.

```bash
# nightly at 22:00, keep 14 daily copies, one off-machine copy
0 22 * * * docker compose -f /opt/noor-hms/docker-compose.yml exec -T db \
  pg_dump -U noor -Fc --no-owner --no-privileges noor > /var/backups/noor-$(date +%F).dump
```

Copy the dumps somewhere that is not the clinic machine — a USB drive rotated
weekly is enough for a single clinic, object storage is better. Test a restore
once a month: `pg_restore` into a scratch database and check that the patient
count and the newest invoice match.

## Updates

```bash
cd /opt/noor-hms
git pull
docker compose up -d --build
docker compose exec app npx prisma migrate deploy
```

Take a `pg_dump` before any update that carries a migration. Sessions survive an
update as long as `AUTH_SECRET` is unchanged.

## What this machine cannot do

It is a single point of failure. If the disk dies, the clinic works from the last
backup and loses everything since. If the internet dies, the desk keeps working
on the local network but WhatsApp stops and patients cannot book from home. Both
are acceptable for a clinic of this size and both should be said out loud before
it goes live.
