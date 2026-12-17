import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { verifyPassword } from '@/lib/password';
import { signSessionToken } from '@/lib/auth-edge';
import { bad, ok } from '@/lib/api';
import { DOCTOR_COOKIE, doctorCookieOptions } from '@/lib/doctor-auth';
import {
  checkLoginAttempts, clientIpFromHeaders, loginKeys, rateLimitResponse,
  recordLoginFailure, resetLoginAttempts,
} from '@/lib/rate-limit';

/** The referring doctor's login — throttled per IP and per account, like every other door here. */
export async function POST(req: NextRequest) {
  const { email, password } = await req.json().catch(() => ({}));
  if (!email || !password) return bad('أدخل البريد وكلمة المرور');

  const keys = loginKeys(clientIpFromHeaders(req.headers), String(email), 'doctor');
  const gate = checkLoginAttempts(keys);
  if (!gate.allowed) return rateLimitResponse(gate.retryAfterSec);

  const user = await prisma.doctorUser.findUnique({
    where: { email: String(email) },
    include: { doctor: { select: { name: true, clinicId: true } } },
  });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    recordLoginFailure(keys);
    return bad('بيانات الدخول غير صحيحة', 401);
  }

  resetLoginAttempts(keys);
  const token = await signSessionToken({
    userId: user.id, clinicId: user.doctor.clinicId, email: user.email, role: 'DOCTOR', sv: user.sessionVersion,
  });
  const res = ok({ name: user.doctor.name });
  res.cookies.set(DOCTOR_COOKIE, token, doctorCookieOptions());
  return res;
}
