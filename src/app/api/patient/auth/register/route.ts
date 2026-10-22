import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { hashPassword } from '@/lib/password';
import { signSessionToken } from '@/lib/auth-edge';
import { bad, ok } from '@/lib/api';
import { isEmail, isPhone, passwordIssue, required } from '@/lib/validation';
import { PATIENT_COOKIE } from '@/lib/patient-auth';

/** Patient signup — a platform user (Vezeeta-style), belongs to no clinic until booking. */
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

  const user = await prisma.patientUser.create({
    data: {
      email, name, phone,
      passwordHash: await hashPassword(password),
      gender: body.gender || null,
      birthDate: body.birthDate ? new Date(body.birthDate) : null,
    },
  });

  const token = await signSessionToken({
    userId: user.id, clinicId: null, email: user.email, role: 'PATIENT',
  });
  const res = ok({ id: user.id });
  res.cookies.set(PATIENT_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 30, path: '/',
  });
  return res;
}
