import { IS_LAB } from './edition';

/**
 * What the lab edition does not have.
 *
 * The clinic edition's patient portal has a doctor directory, appointments, a
 * prescription list, a clinical file, a clinic-invoice list, a doctor chat and a
 * one-time review link. A laboratory has none of them: it has no doctors to book
 * and no Appointment table at all, it bills through LabInvoice, and its patients
 * do not chat with doctors.
 *
 * The list lives here, once, because it was previously spelled twice — as a nav
 * filter and as a guard inside each page — and the two drifted. The middleware
 * answers these paths with a real 404 in the lab build; the nav never offers
 * them.
 */
const HIDDEN = [
  '/patient/doctors',
  '/patient/appointments',
  '/patient/prescriptions',
  '/patient/file',
  '/patient/invoices',
  '/patient/messages',
  '/review',
];

export function labHides(pathname: string): boolean {
  if (!IS_LAB) return false;
  return HIDDEN.some(p => pathname === p || pathname.startsWith(`${p}/`));
}

export const LAB_HIDDEN_PATHS = HIDDEN;
