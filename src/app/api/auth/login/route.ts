import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { verifyPassword } from '@/lib/password';
import { signSessionToken } from '@/lib/auth-edge';
import { bad, ok } from '@/lib/api';
import { SESSION_COOKIE } from '@/lib/auth';

export async function POST(req: NextRequest) {
  const { email, password } = await req.json().catch(() => ({}));
  if (!email || !password) return bad('أدخل البريد وكلمة المرور');

  const user = await prisma.user.findUnique({ where: { email }, include: { clinic: true } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return bad('بيانات الدخول غير صحيحة', 401);
  }

  const token = await signSessionToken({
    userId: user.id, clinicId: user.clinicId, email: user.email, role: user.role,
  });
  const res = ok({ id: user.id, clinic: user.clinic?.name });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 30, path: '/',
  });
  return res;
}
