import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { verifyPassword } from '@/lib/password';
import { signSessionToken } from '@/lib/auth-edge';
import { bad, ok } from '@/lib/api';
import { SESSION_COOKIE, sessionCookieOptions } from '@/lib/auth';
import {
  checkLoginAttempts, clientIpFromHeaders, loginKeys, rateLimitResponse,
  recordLoginFailure, resetLoginAttempts,
} from '@/lib/rate-limit';

/**
 * Clinic login.
 *
 * Throttled per IP and per account: five wrong passwords inside the window
 * lock that key out for a while, so a password list cannot be walked through.
 * Removed team members cannot log in at all.
 */
export async function POST(req: NextRequest) {
  const { email, password } = await req.json().catch(() => ({}));
  if (!email || !password) return bad('أدخل البريد وكلمة المرور');

  const keys = loginKeys(clientIpFromHeaders(req.headers), String(email), 'clinic');
  const gate = checkLoginAttempts(keys);
  if (!gate.allowed) return rateLimitResponse(gate.retryAfterSec);

  const user = await prisma.user.findUnique({ where: { email }, include: { clinic: true } });
  const passwordOk = !!user && !user.deletedAt && (await verifyPassword(password, user.passwordHash));
  if (!user || !passwordOk) {
    recordLoginFailure(keys);
    return bad('بيانات الدخول غير صحيحة', 401);
  }

  resetLoginAttempts(keys);
  const token = await signSessionToken({
    userId: user.id, clinicId: user.clinicId, email: user.email,
    role: user.role, sv: user.sessionVersion,
  });
  const res = ok({ id: user.id, clinic: user.clinic?.name });
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
  return res;
}
