import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { verifyPassword } from '@/lib/password';
import { signSessionToken } from '@/lib/auth-edge';
import { bad, ok } from '@/lib/api';
import { PATIENT_COOKIE, patientCookieOptions } from '@/lib/patient-auth';
import {
  checkLoginAttempts, clientIpFromHeaders, loginKeys, rateLimitResponse,
  recordLoginFailure, resetLoginAttempts,
} from '@/lib/rate-limit';

/** Patient login — throttled per IP and per account, same rules as the clinic side. */
export async function POST(req: NextRequest) {
  const { email, password } = await req.json().catch(() => ({}));
  if (!email || !password) return bad('أدخل البريد وكلمة المرور');

  const keys = loginKeys(clientIpFromHeaders(req.headers), String(email), 'patient');
  const gate = checkLoginAttempts(keys);
  if (!gate.allowed) return rateLimitResponse(gate.retryAfterSec);

  const user = await prisma.patientUser.findUnique({ where: { email } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    recordLoginFailure(keys);
    return bad('بيانات الدخول غير صحيحة', 401);
  }

  resetLoginAttempts(keys);
  const token = await signSessionToken({
    userId: user.id, clinicId: null, email: user.email, role: 'PATIENT', sv: user.sessionVersion,
  });
  const res = ok({
    id: user.id, name: user.name,
    emailVerified: !!user.emailVerifiedAt,
  });
  res.cookies.set(PATIENT_COOKIE, token, patientCookieOptions());
  return res;
}
