import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { bad, ok } from '@/lib/api';
import { clientIpFromHeaders, getVerificationLimiter, rateLimitResponse } from '@/lib/rate-limit';
import { hashVerificationToken, isVerificationTokenExpired } from '@/lib/verification';

/**
 * Confirm an email address from the link in the verification mail.
 * The token is single use and expires after 24 hours.
 */
export async function POST(req: NextRequest) {
  const limiter = getVerificationLimiter();
  const keys = [`verify-ip:${clientIpFromHeaders(req.headers)}`];
  const gate = limiter.check(keys);
  if (!gate.allowed) return rateLimitResponse(gate.retryAfterSec);

  const body = await req.json().catch(() => null);
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  if (!token) return bad('رابط التأكيد غير صالح');

  const user = await prisma.patientUser.findFirst({
    where: { verifyTokenHash: hashVerificationToken(token) },
    select: { id: true, email: true, emailVerifiedAt: true, verifyTokenExp: true },
  });
  if (!user) {
    limiter.fail(keys);
    return bad('رابط التأكيد غير صالح أو مستخدم من قبل', 404);
  }
  if (user.emailVerifiedAt) {
    await prisma.patientUser.update({
      where: { id: user.id }, data: { verifyTokenHash: null, verifyTokenExp: null },
    });
    return ok({ verified: true, email: user.email, alreadyVerified: true });
  }
  if (isVerificationTokenExpired(user.verifyTokenExp)) {
    return bad('رابط التأكيد انتهت صلاحيته — اطلب رابط جديد', 410);
  }

  await prisma.patientUser.update({
    where: { id: user.id },
    data: { emailVerifiedAt: new Date(), verifyTokenHash: null, verifyTokenExp: null },
  });
  limiter.reset(keys);
  return ok({ verified: true, email: user.email, alreadyVerified: false });
}
