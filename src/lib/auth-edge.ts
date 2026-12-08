/** Edge-safe JWT helpers (used by middleware and API routes). */
import { jwtVerify, SignJWT } from 'jose';
import { authSecret } from './env';

/** 30 days, shared by the cookie lifetime and the token expiry. */
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export interface SessionPayload {
  userId: string;
  clinicId: string | null;
  email: string;
  role: string;
  /**
   * Session version of the account when the token was issued. Every request
   * re-checks it against the database, so bumping the column revokes all
   * outstanding tokens for that account immediately.
   */
  sv: number;
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS)
    .sign(authSecret());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, authSecret());
    if (typeof payload.userId !== 'string' || typeof payload.sv !== 'number') return null;
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}
