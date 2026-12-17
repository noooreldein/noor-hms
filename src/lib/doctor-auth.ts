/** The referring doctor's session: its own cookie, its own account table. */
import { cookies } from 'next/headers';
import { prisma } from './db';
import { verifySessionToken, SessionPayload } from './auth-edge';
import { isProduction } from './env';

export const DOCTOR_COOKIE = 'noor_doctor_session';

export function doctorCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isProduction(),
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  };
}

/** Re-validated against the database on every request, so a bumped version revokes at once. */
export async function getDoctorSession(): Promise<(SessionPayload & { doctorId: string }) | null> {
  const token = cookies().get(DOCTOR_COOKIE)?.value;
  if (!token) return null;
  const payload = await verifySessionToken(token);
  if (!payload || payload.role !== 'DOCTOR') return null;
  const account = await prisma.doctorUser.findUnique({
    where: { id: payload.userId },
    select: { id: true, email: true, sessionVersion: true, doctorId: true },
  });
  if (!account || account.sessionVersion !== payload.sv) return null;
  return { ...payload, email: account.email, doctorId: account.doctorId };
}

export async function requireDoctor(): Promise<
  { session: NonNullable<Awaited<ReturnType<typeof getDoctorSession>>>; error?: never } |
  { session?: never; error: Response }
> {
  const session = await getDoctorSession();
  if (!session) return { error: Response.json({ error: 'سجل دخول كطبيب' }, { status: 401 }) };
  return { session };
}
