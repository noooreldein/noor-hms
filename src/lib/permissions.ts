/**
 * Clinic roles and what each may do.
 *
 * These rules are enforced on the server in every route that mutates data.
 * The UI may hide a button, but hiding is never the enforcement.
 */

export type ClinicRole = 'OWNER' | 'DOCTOR' | 'ASSISTANT';

/** Records an assistant must not delete (medical/legal traceability). */
export const PROTECTED_DELETES = ['patient', 'prescription', 'invoice', 'attachment'] as const;
export type ProtectedDelete = (typeof PROTECTED_DELETES)[number];

export function isClinicRole(role: string): role is ClinicRole {
  return role === 'OWNER' || role === 'DOCTOR' || role === 'ASSISTANT';
}

/** Owners and doctors may delete clinical and financial records; assistants may not. */
export function canDelete(role: string, entity: ProtectedDelete): boolean {
  void entity; // the rule is uniform today; keeping the parameter makes intent explicit
  return role === 'OWNER' || role === 'DOCTOR';
}

/**
 * A patient conversation is the doctor's voice. Assistants may read it and may
 * not post into it as the doctor.
 */
export function canPostAsDoctor(role: string): boolean {
  return role === 'OWNER' || role === 'DOCTOR';
}

export const ASSISTANT_DELETE_MESSAGE = 'المساعد مش مسموح له يحذف سجلات المرضى أو الروشتات أو الفواتير أو المرفقات';
export const ASSISTANT_CHAT_MESSAGE = 'المساعد مش مسموح له يرد في محادثة المريض باسم الدكتور';
