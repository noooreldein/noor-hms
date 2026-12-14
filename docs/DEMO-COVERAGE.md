# What the demo walk covers, and what it does not

`node scripts/walk-demo.mjs` walks the built demo (`dist/`) and fails when a screen does
not arrive: a dev-fallback message, a loading state that never resolves, a console or page
error, an HTTP error, or a patient whose file or vitals were never captured into
`demo/fixtures.json`.

Current pass: 10 sidebar routes and every patient file in the bundle (19 screens at 9
patients), no dev fallback, no stuck loading, no errors.

## Covered

Sidebar routes: `/dashboard`, `/dashboard/patients`, `/dashboard/appointments`,
`/dashboard/doctors`, `/dashboard/prescriptions`, `/dashboard/pharmacy`,
`/dashboard/billing`, `/dashboard/messages`, `/dashboard/reports`, `/dashboard/settings`.

Detail routes: `/dashboard/patients/<id>` for every patient in `GET /api/patients`.

The bundle check (no browser): every patient in the list has a captured file and captured
vitals. Both were missing once — the demo carried one patient file for nine patients, and
every file printed the client's fallback
`مفيش بيانات للشاشة دي في النسخة التجريبية (GET /api/patients/<id>/vitals)`.

## Not covered — the next clicks a buyer makes

- **Modals and row menus.** The doctor statement (المستخلص, opened from a row on
  `/dashboard/doctors`), invoice detail, the row menus that hold edit and delete, the
  new-visit editor, the vitals form.
- **The patient portal.** `/patient` and `/patient/login` — the portal invoices screen is
  the one with the balance worth showing.
- **The public booking page** a patient reaches from the clinic's link.
- **Interactions, not just arrivals.** The walk proves a screen paints. It does not click
  a button that mutates (record a note, close the drawer, take a payment), so a demo whose
  writes are not backed by the bundle is not covered.
- **The mobile widths.** The walk loads 1440x900 only; the 390 pass is a separate check.

## What it caught

Both were found by a person reading screens, which is the reason the gate exists:

1. One patient file in the whole bundle: eight of nine rows in المرضى opened
   «جاري تحميل الملف...» forever.
2. The vitals panel on every patient file printed a developer's fallback message with the
   endpoint name in it.

Fixed in 6e377a3 and 68b13c6. The gate was fed both defects and reports them as
`no captured file in the bundle` and `no captured vitals in the bundle`.
