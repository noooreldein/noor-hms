/** Patient session helpers (separate cookie from clinic users). */
import { cookies } from 'next/headers';
import { verifySessionToken } from './auth-edge';

export const PATIENT_COOKIE = 'noor_patient_session';

export async function getPatientSession() {
  const token = cookies().get(PATIENT_COOKIE)?.value;
  if (!token) return null;
  const s = await verifySessionToken(token);
  return s?.role === 'PATIENT' ? s : null;
}

export async function requirePatient(): Promise<
  { session: NonNullable<Awaited<ReturnType<typeof getPatientSession>>>; error?: never } |
  { session?: never; error: Response }
> {
  const session = await getPatientSession();
  if (!session) return { error: Response.json({ error: 'سجل دخول كمريض' }, { status: 401 }) };
  return { session };
}
