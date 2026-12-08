/** Server-side auth utilities (API routes). */
import { cookies } from 'next/headers';
import { prisma } from './db';
import { SESSION_MAX_AGE_SECONDS, verifySessionToken, SessionPayload } from './auth-edge';
import { isProduction } from './env';
import { sessionFromAccount, sessionStillValid } from './session-policy';

export const SESSION_COOKIE = 'noor_session';

/** Cookie flags shared by login, register and logout. */
export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isProduction(),
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

/**
 * Resolve the current clinic session.
 *
 * The JWT is only a hint: the user row is re-read on every request so a
 * removed team member, a deleted account or a bumped session version takes
 * effect immediately instead of when the 30-day token expires.
 */
export async function getSession(): Promise<SessionPayload | null> {
  const token = cookies().get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const payload = await verifySessionToken(token);
  if (!payload || payload.role === 'PATIENT') return null;

  const account = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: {
      id: true, clinicId: true, email: true, role: true,
      sessionVersion: true, deletedAt: true,
    },
  });
  if (!sessionStillValid(payload, account) || !account || !account.clinicId) return null;
  return sessionFromAccount(account);
}

/** Throws-safe helper for API routes: returns the session or a 401 Response. */
export async function requireSession(): Promise<
  { session: SessionPayload; error?: never } | { session?: never; error: Response }
> {
  const session = await getSession();
  if (!session || !session.clinicId) {
    return {
      error: Response.json({ error: 'غير مصرح — سجل الدخول أولاً' }, { status: 401 }),
    };
  }
  return { session };
}
