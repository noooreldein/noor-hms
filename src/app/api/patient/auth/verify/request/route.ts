import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { bad, ok } from '@/lib/api';
import { requirePatient } from '@/lib/patient-auth';
import { getEmailSender } from '@/lib/email';
import { clientIpFromHeaders, getVerificationLimiter, rateLimitResponse } from '@/lib/rate-limit';
import { createVerificationToken, verificationLink } from '@/lib/verification';

/** Send (or resend) the verification link for the signed-in patient account. */
export async function POST(req: NextRequest) {
  const { session, error } = await requirePatient();
  if (error) return error;

  const limiter = getVerificationLimiter();
  const keys = [
    `verify-ip:${clientIpFromHeaders(req.headers)}`,
    `verify-account:${session.userId}`,
  ];
  const gate = limiter.check(keys);
  if (!gate.allowed) return rateLimitResponse(gate.retryAfterSec);

  const user = await prisma.patientUser.findUnique({
    where: { id: session.userId },
    select: { id: true, name: true, email: true, emailVerifiedAt: true },
  });
  if (!user) return bad('الحساب غير موجود', 404);
  if (user.emailVerifiedAt) return ok({ alreadyVerified: true, sent: false });

  limiter.fail(keys); // resend is itself rate limited
  const verification = createVerificationToken();
  await prisma.patientUser.update({
    where: { id: user.id },
    data: { verifyTokenHash: verification.hash, verifyTokenExp: verification.expiresAt },
  });

  const link = verificationLink(new URL(req.url).origin, verification.token);
  try {
    await getEmailSender().send({
      to: user.email,
      subject: 'رابط تأكيد البريد — مدار HMS',
      text:
        `أهلاً ${user.name}،\n\n` +
        `هذا رابط تأكيد بريدك (صالح 24 ساعة):\n${link}\n\n` +
        'إن لم تكن أنت من طلب الرابط، فتجاهل الرسالة.',
    });
  } catch (error) {
    console.error('[patient-verify] sending verification email failed', error);
    return bad('تعذر إرسال رسالة التأكيد — أعد المحاولة', 502);
  }

  return ok({ sent: true, alreadyVerified: false });
}
