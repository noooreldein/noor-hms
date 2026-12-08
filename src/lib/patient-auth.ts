/** Patient session helpers (separate cookie from clinic users). */
import { cookies } from 'next/headers';
import { prisma } from './db';
import { verifySessionToken, SessionPayload } from './auth-edge';
import { isProduction } from './env';
import { patientSessionStillValid } from './session-policy';

export const PATIENT_COOKIE = 'noor_patient_session';

export function patientCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isProduction(),
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  };
}

/** The patient session, re-validated against the database on every request. */
export async function getPatientSession(): Promise<SessionPayload | null> {
  const token = cookies().get(PATIENT_COOKIE)?.value;
  if (!token) return null;
  const payload = await verifySessionToken(token);
  if (!payload || payload.role !== 'PATIENT') return null;

  const account = await prisma.patientUser.findUnique({
    where: { id: payload.userId },
    select: { id: true, email: true, sessionVersion: true },
  });
  if (!patientSessionStillValid(payload, account)) return null;
  return { ...payload, email: account!.email };
}

export async function requirePatient(): Promise<
  { session: NonNullable<Awaited<ReturnType<typeof getPatientSession>>>; error?: never } |
  { session?: never; error: Response }
> {
  const session = await getPatientSession();
  if (!session) return { error: Response.json({ error: 'سجل دخول كمريض' }, { status: 401 }) };
  return { session };
}
