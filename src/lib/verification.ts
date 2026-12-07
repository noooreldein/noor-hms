/** Email verification tokens for patient accounts. */
import { createHash, randomBytes } from 'crypto';

export const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function hashVerificationToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** A fresh single-use token; only its hash is stored. */
export function createVerificationToken(now = Date.now()) {
  const token = randomBytes(32).toString('hex');
  return {
    token,
    hash: hashVerificationToken(token),
    expiresAt: new Date(now + VERIFY_TOKEN_TTL_MS),
  };
}

export function verificationLink(baseUrl: string, token: string): string {
  const origin = baseUrl.replace(/\/+$/, '');
  return `${origin}/patient/verify?token=${encodeURIComponent(token)}`;
}

export function isVerificationTokenExpired(expiresAt: Date | null, now = new Date()): boolean {
  if (!expiresAt) return true;
  return expiresAt.getTime() <= now.getTime();
}
