import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { verifyPassword } from '@/lib/password';
import { signSessionToken } from '@/lib/auth-edge';
import { bad, ok } from '@/lib/api';
import { PATIENT_COOKIE } from '@/lib/patient-auth';

export async function POST(req: NextRequest) {
  const { email, password } = await req.json().catch(() => ({}));
  if (!email || !password) return bad('أدخل البريد وكلمة المرور');

  const user = await prisma.patientUser.findUnique({ where: { email } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return bad('بيانات الدخول غير صحيحة', 401);
  }

  const token = await signSessionToken({
    userId: user.id, clinicId: null, email: user.email, role: 'PATIENT',
  });
  const res = ok({ id: user.id, name: user.name });
  res.cookies.set(PATIENT_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 30, path: '/',
  });
  return res;
}
