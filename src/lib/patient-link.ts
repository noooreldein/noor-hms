/**
 * The patient-record hijack gate.
 *
 * A clinic patient record can be attached to a portal account by matching the
 * email the clinic recorded. That is only safe when
 *   1. the account proved it owns that email (verified), and
 *   2. the record is not already owned by a different account.
 * Otherwise a stranger could register with a victim's email, book at the same
 * clinic, and be handed the victim's file.
 */

export interface LinkRequester {
  id: string;
  email: string;
  emailVerifiedAt: Date | null;
}

export interface LinkCandidate {
  id: string;
  patientUserId: string | null;
  email: string | null;
}

export type LinkDecision =
  /** No record to reuse: create a fresh patient record for this account. */
  | { kind: 'create'; reason: 'no-record' | 'unverified' | 'owned-by-other' }
  /** The record is already this account's. */
  | { kind: 'use-existing' }
  /** Safe to attach this account to an existing unowned record. */
  | { kind: 'bind' };

export function emailsMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function decidePatientLink(
  requester: LinkRequester,
  candidate: LinkCandidate | null,
): LinkDecision {
  if (!candidate) return { kind: 'create', reason: 'no-record' };
  if (candidate.patientUserId && candidate.patientUserId === requester.id) return { kind: 'use-existing' };
  if (candidate.patientUserId) return { kind: 'create', reason: 'owned-by-other' };
  if (!requester.emailVerifiedAt) return { kind: 'create', reason: 'unverified' };
  if (!emailsMatch(candidate.email, requester.email)) return { kind: 'create', reason: 'no-record' };
  return { kind: 'bind' };
}
