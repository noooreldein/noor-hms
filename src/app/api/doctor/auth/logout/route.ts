import { ok } from '@/lib/api';
import { DOCTOR_COOKIE } from '@/lib/doctor-auth';

export async function POST() {
  const res = ok({ ok: true });
  res.cookies.set(DOCTOR_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
