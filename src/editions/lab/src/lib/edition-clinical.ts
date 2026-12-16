/**
 * The clinical file, as the shared screens see it — in a laboratory, there is
 * none. A visit note, a vital sign and a prescription belong to a consultation;
 * a lab receives an order and issues a result, which is a different record and
 * lives in its own tables.
 *
 * These stubs keep the patient screen and the portal compiling without carrying
 * a single clinic component into the lab build.
 *
 * Materialised by `node scripts/edition.mjs prepare lab`.
 */
export function ClinicalVisitsPanel(_props: any) {
  return null;
}

export function VisitNoteEditor(_props: any) {
  return null;
}

export function VitalsPanel(_props: any) {
  return null;
}
