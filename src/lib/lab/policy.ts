/**
 * Who may sign a result out.
 *
 * Two-step authorisation is a policy, not a rule of the software. In a small lab
 * the person who runs the test is the person who signs it, and a system that
 * refuses makes people share a login — which is worse than the risk it was
 * trying to remove. So the lab chooses, and the choice is recorded on every
 * result that is released: a report must always say who signed it and under
 * which policy, even if the policy later changes.
 */

export type AuthorisationPolicy = 'SELF' | 'SECOND_PERSON';

/**
 * What a lab gets unless it decides otherwise.
 *
 * One person working alone cannot require a second signature; a lab with more
 * than one active user gets the safer default, because at that point a second
 * pair of eyes costs nothing.
 */
export function defaultPolicy(activeUsers: number): AuthorisationPolicy {
  return activeUsers > 1 ? 'SECOND_PERSON' : 'SELF';
}

export interface Authoriser {
  id: string;
  /** Lab manager or owner: may always authorise, and may authorise their own entry under SELF. */
  canAuthorise: boolean;
}

export type AuthorisationCheck =
  | { ok: true }
  | { ok: false; reason: 'NOT_ALLOWED' | 'SAME_PERSON' | 'NOT_ENTERED' };

/**
 * Can this person release this result?
 *
 * A result that was never entered cannot be authorised; under SECOND_PERSON the
 * authoriser must not be the person who entered it; and whoever authorises must
 * be allowed to, whatever the policy says.
 */
export function canAuthorise(
  policy: AuthorisationPolicy,
  result: { enteredById: string | null },
  actor: Authoriser,
): AuthorisationCheck {
  if (!result.enteredById) return { ok: false, reason: 'NOT_ENTERED' };
  if (!actor.canAuthorise) return { ok: false, reason: 'NOT_ALLOWED' };
  if (policy === 'SECOND_PERSON' && result.enteredById === actor.id) {
    return { ok: false, reason: 'SAME_PERSON' };
  }
  return { ok: true };
}

export const POLICY_LABEL: Record<AuthorisationPolicy, string> = {
  SELF: 'نفس الشخص يقدر يعتمد نتيجته',
  SECOND_PERSON: 'شخص تاني لازم يعتمد النتيجة',
};
