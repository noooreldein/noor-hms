# What the demo walk covers, and what it does not

`node scripts/walk-demo.mjs` walks the built demo (`dist/`) and fails when a screen does
not arrive: a dev-fallback message, a loading state that never resolves, a console or page
error, an HTTP error, or a patient whose file or vitals were never captured into
`demo/fixtures.json`.

Current pass: 10 sidebar routes and every patient file in the bundle (19 screens at 9
patients), five modals and row menus, the portal and the two public pages, and 14 screens
measured at 390 wide — no dev fallback, no stuck loading, no errors, nothing outside the
viewport.

Run it in parts when the shell is short-lived: `PHASES=bundle,screens node scripts/walk-demo.mjs`,
then `PHASES=modals,portal`, then `PHASES=narrow`.

## Covered

Sidebar routes: `/dashboard`, `/dashboard/patients`, `/dashboard/appointments`,
`/dashboard/doctors`, `/dashboard/prescriptions`, `/dashboard/pharmacy`,
`/dashboard/billing`, `/dashboard/messages`, `/dashboard/reports`, `/dashboard/settings`.

Detail routes: `/dashboard/patients/<id>` for every patient in `GET /api/patients`.

The bundle check (no browser): every patient in the list has a captured file and captured
vitals. Both were missing once — the demo carried one patient file for nine patients, and
every file printed the client's fallback
`مفيش بيانات للشاشة دي في النسخة التجريبية (GET /api/patients/<id>/vitals)`.

## Covered since

- **Modals and row menus**: المستخلص on `/dashboard/doctors`, صرف دواء on
  `/dashboard/pharmacy`, زيارة جديدة and تعديل البيانات on a patient file, the row menu on
  المرضى (فتح الملف / تعديل / حذف). A modal must open, say something, and carry no dev
  fallback.
- **The portal**: `/patient`, `/patient/invoices`, `/patient/file`, and `/patient/login`.
- **The public pages**: `/login`, `/register`.
- **390 wide, measured**: page-level horizontal overflow and the count of elements outside
  the viewport (excluding the nav drawer and anything inside a scroller), per screen.

## Not covered — the next clicks a buyer makes

- **The portal's login in the demo.** `/patient/login` submits to `/api/patient/auth/login`,
  which a static bundle cannot answer, so the form never gets past itself. The portal's
  screens load by URL only.
- **Writes.** The walk proves a screen paints and a modal opens. It does not take a
  payment, record a note, or close the drawer, so a demo whose writes are not backed by the
  bundle is not covered.
- **Invoice detail and the delete confirmation** behind the row menu: opened, not exercised.
- **Widths between 390 and 1440.** Only the two ends are measured.

## What it caught

Both were found by a person reading screens, which is the reason the gate exists:

1. One patient file in the whole bundle: eight of nine rows in المرضى opened
   «جاري تحميل الملف...» forever.
2. The vitals panel on every patient file printed a developer's fallback message with the
   endpoint name in it.
3. The portal's file screen sat on «جاري تحميل ملفك الطبي...» — `/api/patient/file` and the
   portal's other endpoints were never captured.
4. `/dashboard/reports` scrolled sideways by 176px at 390: four chart cards refused to
   shrink below their content because a grid item defaults to `min-width:auto`. Fixed with
   `min-w-0`; measured 176px before, 0px after.

Fixed in 6e377a3 and 68b13c6. The gate was fed both defects and reports them as
`no captured file in the bundle` and `no captured vitals in the bundle`.
