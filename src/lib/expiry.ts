/**
 * When a batch expires, and how close is close.
 *
 * Pure date arithmetic with no database and no edition: the clinic asks it about
 * a medicine on the shelf, and anything else that has to say "this expires on
 * the 30th" asks the same function rather than keeping a second copy of the rule.
 */
/** How many days before its expiry date a batch starts warning. */
export const EXPIRY_WARN_DAYS = 30;

export type ExpiryState = 'none' | 'ok' | 'expiring' | 'expired';

export function daysUntil(expiryDate: Date | string | null | undefined, now: Date = new Date()): number | null {
  if (!expiryDate) return null;
  const end = new Date(expiryDate);
  if (Number.isNaN(end.getTime())) return null;
  const a = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  const b = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((a - b) / 86_400_000);
}

/**
 * Where a batch sits relative to its expiry date. A batch expires at the end of
 * its expiry day, so the day itself is still sellable ("expiring", not
 * "expired"); the day after is not.
 */
export function expiryState(
  expiryDate: Date | string | null | undefined,
  now: Date = new Date(),
  warnDays: number = EXPIRY_WARN_DAYS,
): ExpiryState {
  const days = daysUntil(expiryDate, now);
  if (days == null) return 'none';
  if (days < 0) return 'expired';
  if (days <= warnDays) return 'expiring';
  return 'ok';
}

