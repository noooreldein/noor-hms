import { IS_LAB } from './edition';

/**
 * What the lab edition has, and what it does not.
 *
 * The clinic edition's patient portal has a doctor directory, appointments, a prescription list, a
 * clinical file, a clinic-invoice list, a patient-to-doctor chat and a one-time review link. A
 * laboratory has none of them: no doctors to book, no Appointment table at all, billing through
 * LabInvoice, and no doctor to chat with.
 *
 * The list lives here, once, because it was previously spelled twice — as a nav filter and as a guard
 * inside each page — and the two drifted. The middleware answers a hidden path with a real 404 in the
 * lab build; the nav never offers one.
 *
 * Each entry carries its reason, so that taking a page off this list reads as a decision rather than
 * a deletion. `/patient/invoices` left the list when the lab grew its own invoice read: a lab patient
 * now sees what they owe from LabInvoice, under /patient/lab/invoices, and the clinic invoice screen
 * is still hidden.
 */
type Entry = { path: string; why: string };

const HIDDEN: Entry[] = [
  { path: '/patient/doctors', why: 'a lab has no doctors to book' },
  { path: '/patient/appointments', why: 'a lab has no appointment book' },
  { path: '/patient/prescriptions', why: 'a lab has no prescriptions' },
  { path: '/patient/file', why: 'a clinical file is the clinic edition, not a laboratory' },
  { path: '/patient/invoices', why: 'clinic invoices; the lab bills through LabInvoice at /patient/lab/invoices' },
  { path: '/patient/messages', why: 'the patient-to-doctor chat; a lab has no doctors to write to' },
  { path: '/review', why: 'a one-time doctor-review link; the lab has no appointments to review' },
];

/** The patient pages the lab edition does have. A page here is served, not hidden. */
export const LAB_PATIENT_PAGES: Entry[] = [
  { path: '/patient/lab', why: 'the patient\'s own orders and released reports' },
  { path: '/patient/lab/invoices', why: 'what the patient owes, read from LabInvoice' },
  { path: '/patient/assistant', why: 'the lab\'s front desk: answers from the patient\'s own record and refuses anything clinical' },
];

export function labHides(pathname: string): boolean {
  if (!IS_LAB) return false;
  return HIDDEN.some(e => pathname === e.path || pathname.startsWith(`${e.path}/`));
}

export const LAB_HIDDEN_PATHS = HIDDEN.map(e => e.path);
export const LAB_HIDDEN_REASONS = Object.fromEntries(HIDDEN.map(e => [e.path, e.why]));
