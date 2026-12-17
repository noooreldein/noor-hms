import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { hashPassword } from '@/lib/password';
import { signSessionToken } from '@/lib/auth-edge';
import { bad, ok } from '@/lib/api';
import { isEmail, isPhone, passwordIssue, required } from '@/lib/validation';
import { PATIENT_COOKIE, patientCookieOptions } from '@/lib/patient-auth';
import { getEmailSender } from '@/lib/email';
import { createVerificationToken, verificationLink } from '@/lib/verification';

/**
 * Patient signup — a platform user (Vezeeta-style), belongs to no clinic until booking.
 *
 * The account starts unverified. It can browse, book (creating its own new
 * record) but it cannot be attached to an existing clinic patient record until
 * it proves it owns this email — see src/lib/patient-link.ts.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body) return bad('بيانات غير صالحة');
  const { name, email, password, phone } = body;
  if (!required(name)) return bad('الاسم مطلوب');
  if (!isEmail(email)) return bad('بريد إلكتروني غير صالح');
  if (!isPhone(phone)) return bad('رقم هاتف غير صالح');
  const pwIssue = passwordIssue(password);
  if (pwIssue) return bad(pwIssue);

  const exists = await prisma.patientUser.findUnique({ where: { email } });
  if (exists) return bad('هذا البريد مسجل بالفعل');

  const verification = createVerificationToken();
  const user = await prisma.patientUser.create({
    data: {
      email, name, phone,
      passwordHash: await hashPassword(password),
      gender: body.gender || null,
      birthDate: body.birthDate ? new Date(body.birthDate) : null,
      verifyTokenHash: verification.hash,
      verifyTokenExp: verification.expiresAt,
    },
  });

  const link = verificationLink(new URL(req.url).origin, verification.token);
  try {
    await getEmailSender().send({
      to: user.email,
      subject: 'أكد بريدك — مدار HMS',
      text:
        `أهلاً ${user.name}،\n\n` +
        `أكد بريدك الإلكتروني من هذا الرابط (صالح 24 ساعة):\n${link}\n\n` +
        'التأكيد مطلوب قبل ما نقدر نربط حسابك بملفك الطبي في العيادة.',
    });
  } catch (error) {
    // The account exists and the user can ask for another link later; do not
    // fail the signup because the mail provider hiccuped.
    console.error('[patient-register] verification email failed', error);
  }

  const token = await signSessionToken({
    userId: user.id, clinicId: null, email: user.email, role: 'PATIENT', sv: user.sessionVersion,
  });
  const res = ok({ id: user.id, emailVerified: false, verificationSent: true });
  res.cookies.set(PATIENT_COOKIE, token, patientCookieOptions());
  return res;
}
