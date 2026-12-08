/** Helpers for the inbound webhook: who a number belongs to, and is it really Meta. */
import { createHmac, timingSafeEqual } from 'crypto';

/** Digits only, last 10 of them: 01000000007 and +201000000007 agree. */
export function phoneKey(phone: string): string {
  const digits = String(phone ?? '').replace(/\D/g, '');
  return digits.slice(-10);
}

/** X-Hub-Signature-256 over the raw body, in constant time. */
export function validSignature(rawBody: string, header: string | null, appSecret: string | undefined): boolean {
  if (!appSecret) return false;
  if (!header || !header.startsWith('sha256=')) return false;
  const expected = createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex');
  const given = header.slice('sha256='.length);
  if (given.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(given, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}
