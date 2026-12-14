# Free hosted demo: Render + Neon

A card-free demo of the clinic system that anyone can open with a link. It is a
demo, not a clinic's production install: the WhatsApp number cannot be connected
here, and the service sleeps when nobody is using it. The production shape for a
real clinic is `docs/DESK-MACHINE.md`.

Nothing in this file creates an account. Both providers are signed up for with a
GitHub login, and neither asks for a card.

## What this gives you, and what it does not

| Works | Does not |
| --- | --- |
| The whole desk: patients, appointments, prescriptions, pharmacy, billing, reports, settings | The clinic's own WhatsApp number (needs a process that never sleeps) |
| The patient portal, on its own login | Reminder cron, unless something outside hits the endpoint |
| A seeded day of real data, including one conversation | Instant first load — a sleeping service takes about a minute to wake |
| Outbox logging of every message that would have been sent | Anything actually delivered to a patient |

## 1. Neon (the database)

Render's own free Postgres expires 30 days after creation, so the database lives
on Neon.

1. neon.com → sign in with GitHub → **New Project**. Region: the one closest to
   Egypt (AWS `eu-central-1` / Frankfurt is the usual choice). Postgres 16.
2. Open **Connect** and copy **two** strings:
   - the **direct** connection string (`...@ep-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`)
   - the **pooled** one, which contains `-pooler` in the host.
3. Use the **direct** string as `DATABASE_URL`. The app runs as a single Render
   instance, so the pooler buys nothing, and `prisma migrate deploy` needs a
   connection that supports DDL and advisory locks — the pooled endpoint does not
   reliably. If the app is ever scaled past one instance, add
   `directUrl = env("DIRECT_URL")` to the datasource, keep the pooled string in
   `DATABASE_URL` with `?pgbouncer=true&connection_limit=1`, and put the direct
   string in `DIRECT_URL`.
4. Do not create the tables by hand. `prisma migrate deploy` does it, and CI
   fails the build if `schema.prisma` and `prisma/migrations` ever disagree.

## 2. Render (the app)

1. render.com → sign in with GitHub → **New → Web Service** → pick the repo.
2. Settings:
   - **Language** Node, **Region** Frankfurt (same as Neon, so queries stay local)
   - **Branch** `main`
   - **Build command** `npm ci && npx prisma migrate deploy && npm run build`
   - **Start command** `npm start`
   - **Instance type** Free
   - **Health check path** `/login`
3. Environment variables:

| Name | Value | Secret | Why |
| --- | --- | --- | --- |
| `DATABASE_URL` | the Neon **direct** string | yes | the app's only data store |
| `AUTH_SECRET` | `openssl rand -base64 48` | yes | sessions; the server refuses to boot without 32+ characters, and changing it signs everyone out |
| `NODE_ENV` | `production` | no | Render sets it, listed so nobody unsets it |
| `ALLOW_DEMO_SEED` | `1` | no | see step 3 — remove it after seeding |
| `EMAIL_WEBHOOK_URL` | unset | — | without it, verification links go to the server log, which is right for a demo |
| `CRON_SECRET` | unset for now | — | only needed if something calls `/api/cron/reminders` |

4. **Deploy.** The first build takes a few minutes; Prisma's client is generated
   by `postinstall`.

## 3. Seed the demo data

The demo seed empties the tables it touches, so it refuses to run with
`NODE_ENV=production` unless `ALLOW_DEMO_SEED=1` is set. That guard exists so a
production database cannot be wiped by a stray command — do not remove it.

Run it **from a laptop**, pointed at Neon, once, after the first deploy has
created the tables:

```bash
export DATABASE_URL="postgresql://...@ep-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require"
npm ci
NODE_ENV=production ALLOW_DEMO_SEED=1 node prisma/seed-demo.mjs
```

It prints counts when it finishes (`patients`, `appointmentsToday`, `invoices`,
`medicines`, `owner`). Re-running it is safe: it clears its own tables first,
including `PatientUser` and the chat thread. Then remove `ALLOW_DEMO_SEED` from
Render and redeploy, so nothing can reseed the demo by accident.

## 4. Verify, the way a visitor will

1. Open the Render URL. Expect a one-minute wait if the service was asleep.
2. Sign in with the credentials printed on the sign-in page:
   `hoda@nileclinic.eg` / `clinic-demo-2026`.
3. Dashboard shows today's queue. Billing shows six invoices with money in them.
   Messages shows one conversation.
4. Settings → WhatsApp says **غير متصل** and explains in amber that messages are
   recorded in the outbox and not delivered. That is the honest state, not a bug.
5. Sign out, then open `/patient/login` and sign in with
   `ahmed.samir@example.eg` / `patient-demo-2026`: the patient sees their visit,
   an invoice with a balance, a prescription and an attachment.

## 5. Things that will look wrong, and are not

- **The first load after a quiet hour takes about a minute.** Render spins a free
  service down after 15 minutes without traffic; Neon suspends its compute too.
- **No WhatsApp delivery.** The demo has no provider connected; every message is
  written to the outbox with its reason. Connecting the clinic's own number needs
  a long-running process and a QR pairing, which is `docs/DESK-MACHINE.md`.
- **No reminder messages.** `/api/cron/reminders` is never called. If it is ever
  wanted, a free GitHub Actions schedule hitting it with `CRON_SECRET` is enough —
  but in demo mode nothing is sent anyway.
- **Uploads stay small.** Attachments live in the database as base64, capped at
  3 MB, and Neon's free plan is 1 GB total.

## 6. If something breaks

- Build fails on `prisma migrate deploy`: `DATABASE_URL` is the pooled string.
  Use the direct one.
- Build fails on the migrate-diff gate in CI, not here: commit the missing
  migration, `npx prisma migrate diff --from-migrations prisma/migrations
  --to-schema-datamodel prisma/schema.prisma --script` should print an empty
  migration.
- The site loads but every page 500s: the tables do not exist — the seed step was
  run before `prisma migrate deploy`.
- Sessions drop for everyone: `AUTH_SECRET` changed between deploys.
