/**
 * Authorising the reminder job.
 *
 * The secret is compared in constant time: a plain `===` on a string returns as
 * soon as two characters differ, which is a timing signal an attacker can use to
 * recover the secret one character at a time.
 */
import { timingSafeEqual } from 'node:crypto';

export function sameSecret(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** True when the request carries `Bearer <CRON_SECRET>`, and the secret is set. */
export function cronAuthorised(header: string | null, secret: string | undefined): boolean {
  if (!secret) return false;
  return sameSecret(header ?? '', `Bearer ${secret}`);
}
