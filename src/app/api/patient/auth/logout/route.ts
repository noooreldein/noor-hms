import { ok } from '@/lib/api';
import { PATIENT_COOKIE, patientCookieOptions } from '@/lib/patient-auth';

export async function POST() {
  const res = ok({ done: true });
  res.cookies.set(PATIENT_COOKIE, '', { ...patientCookieOptions(), maxAge: 0 });
  return res;
}
