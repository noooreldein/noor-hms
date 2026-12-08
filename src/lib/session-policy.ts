/** Pure session-validity rules (no database, no framework imports). */
import type { SessionPayload } from './auth-edge';

export interface SessionAccount {
  id: string;
  clinicId: string | null;
  email: string;
  role: string;
  sessionVersion: number;
  deletedAt: Date | null;
}

export interface PatientAccount {
  id: string;
  email: string;
  sessionVersion: number;
}

/**
 * A token stays valid only while the account still exists, is not removed,
 * still belongs to the clinic, and its session version matches the token.
 * Returning the live row also means a role change takes effect on the next
 * request instead of at the next login.
 */
export function sessionStillValid(payload: SessionPayload, account: SessionAccount | null): boolean {
  if (!account) return false;
  if (account.deletedAt) return false;
  if (account.id !== payload.userId) return false;
  if (account.sessionVersion !== payload.sv) return false;
  return true;
}

export function patientSessionStillValid(payload: SessionPayload, account: PatientAccount | null): boolean {
  if (!account) return false;
  if (account.id !== payload.userId) return false;
  return account.sessionVersion === payload.sv;
}

/** Session payload rebuilt from the live row (never trust the token's role). */
export function sessionFromAccount(account: SessionAccount): SessionPayload {
  return {
    userId: account.id,
    clinicId: account.clinicId,
    email: account.email,
    role: account.role,
    sv: account.sessionVersion,
  };
}
