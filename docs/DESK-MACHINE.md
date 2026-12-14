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

The repo already carries the stack: `deploy/docker-compose.yml` (Postgres, the
app, and the license gate that is the only published port), `deploy/gate/` for the
gate itself, and `deploy/provision.sh` which does the whole install from a license
code.

```bash
sudo apt update && sudo apt install -y docker.io docker-compose-plugin git openssl
sudo usermod -aG docker "$USER"   # then log out and back in
git clone https://github.com/noooreldein/noor-hms.git /opt/noor-hms
cd /opt/noor-hms
./deploy/provision.sh MH-XXXX-XXXX-XXXX    # the code sent to the clinic
```

`provision.sh` copies `deploy/.env.example` to `deploy/.env`, generates
`DB_PASSWORD` and `AUTH_SECRET` with `openssl`, writes the license code, and
brings the stack up. The variables it fills:

| Name | What it is |
| --- | --- |
| `DB_PASSWORD` | password of the bundled Postgres; generated, never typed |
| `AUTH_SECRET` | session secret, 32+ characters; changing it signs everyone out |
| `LICENSE_CODE` | the activation code (`MS-/MH-/MP-XXXX-XXXX-XXXX`) |
| `HTTP_PORT` | the port the gate publishes (default 80) |
| `LICENSE_API` | the central license service; leave as is |
| `SUPPORT_WHATSAPP` | the number shown on the activation screen |

Apply the schema once, then open the site:

```bash
docker compose -f deploy/docker-compose.yml exec web npx prisma migrate deploy
```

Register the owner account (registration closes after the first one), fill in the
clinic's details, and add the team.

### HTTPS

The gate publishes plain HTTP on `HTTP_PORT`. For a clinic on a local network that
is enough. For a domain over the internet, put TLS in front of it — either a
Caddy container reverse-proxying to `gate:8080`, or a Cloudflare Tunnel so the
machine needs no open port at all. Do not expose Postgres or the app container:
only the gate is published, and that is deliberate.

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
