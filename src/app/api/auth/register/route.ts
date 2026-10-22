import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { hashPassword } from '@/lib/password';
import { signSessionToken } from '@/lib/auth-edge';
import { bad, ok } from '@/lib/api';
import { isEmail, passwordIssue, required } from '@/lib/validation';
import { SESSION_COOKIE } from '@/lib/auth';

/** Signup = create clinic (tenant) + owner user in one transaction. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body) return bad('بيانات غير صالحة');
  const { name, email, password, clinicName, specialty, phone } = body;
  if (!required(name) || !required(clinicName)) return bad('الاسم واسم العيادة مطلوبان');
  if (!isEmail(email)) return bad('بريد إلكتروني غير صالح');
  const pwIssue = passwordIssue(password);
  if (pwIssue) return bad(pwIssue);

  // one activation per deployed copy — the buyer sets up once
  const activated = await prisma.clinic.findFirst();
  if (activated) return bad('النظام مفعل بالفعل — سجل دخولك', 403);

  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) return bad('هذا البريد مسجل بالفعل — سجل الدخول');

  const result = await prisma.$transaction(async tx => {
    const clinic = await tx.clinic.create({
      data: {
        name: clinicName, specialty: specialty || null, phone: phone || null,
        trialEndsAt: new Date(Date.now() + 14 * 24 * 3600 * 1000),
      },
    });
    const user = await tx.user.create({
      data: {
        email, name,
        passwordHash: await hashPassword(password),
        role: 'OWNER',
        clinicId: clinic.id,
      },
    });
    return { user, clinic };
  });

  const token = await signSessionToken({
    userId: result.user.id, clinicId: result.clinic.id,
    email: result.user.email, role: result.user.role,
  });
  const res = ok({ id: result.user.id });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 30, path: '/',
  });
  return res;
}
