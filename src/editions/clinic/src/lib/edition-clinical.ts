/**
 * The clinical file, as the shared screens see it.
 *
 * A patient's visit notes, vitals and prescriptions are the clinic edition's:
 * a laboratory receives orders and issues results, it does not record a
 * consultation. The patient screen and the patient portal import from here, so
 * the lab edition compiles against stubs that render nothing instead of against
 * components it must not have.
 *
 * Materialised by `node scripts/edition.mjs prepare clinic`.
 */
export { ClinicalVisitsPanel } from '@/components/ClinicalVisitsPanel';
export { VisitNoteEditor } from '@/components/VisitNoteEditor';
export { VitalsPanel } from '@/components/VitalsPanel';
