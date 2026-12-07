/**
 * The database is the last word on double booking: the exclusion constraint
 * `Appointment_no_overlap` rejects any overlapping pair for the same doctor.
 * This module turns that database error into a clean 409 for the caller.
 */

export const SLOT_TAKEN_MESSAGE = 'الميعاد ده اتحجز في نفس اللحظة — اختار ميعاد تاني';

export const SLOT_UNAVAILABLE_MESSAGE = 'الميعاد ده مش متاح — اختار ميعاد من المتاح';

export const SLOTS_NOT_CONFIGURED_MESSAGE =
  'مواعيد العمل لسه متظبطتش — اضبط مواعيد العيادة من الإعدادات الأول';

export const OVERLAP_CONSTRAINT = 'Appointment_no_overlap';

/** Prisma surfaces exclusion violations as a raw query error (23P01) or in the message. */
export function isOverlapViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: string; message?: string; meta?: { code?: string; message?: string } };
  if (candidate.code === '23P01' || candidate.meta?.code === '23P01') return true;
  const message = `${candidate.message ?? ''} ${candidate.meta?.message ?? ''}`;
  return message.includes(OVERLAP_CONSTRAINT) || message.includes('conflicting key value violates exclusion constraint');
}
