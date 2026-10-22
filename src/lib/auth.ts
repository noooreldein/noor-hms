/** Server-side auth utilities (API routes). */
import { cookies } from 'next/headers';
import { verifySessionToken, SessionPayload } from './auth-edge';

export const SESSION_COOKIE = 'noor_session';

export async function getSession(): Promise<SessionPayload | null> {
  const token = cookies().get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifySessionToken(token);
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
