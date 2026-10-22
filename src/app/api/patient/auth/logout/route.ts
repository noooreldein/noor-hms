import { ok } from '@/lib/api';
import { PATIENT_COOKIE } from '@/lib/patient-auth';

export async function POST() {
  const res = ok({ done: true });
  res.cookies.set(PATIENT_COOKIE, '', { maxAge: 0, path: '/' });
  return res;
}
