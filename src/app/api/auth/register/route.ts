import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { hashPassword } from '@/lib/password';
import { signSessionToken } from '@/lib/auth-edge';
import { bad, ok } from '@/lib/api';
import { isEmail, passwordIssue, required } from '@/lib/validation';
import { SESSION_COOKIE, sessionCookieOptions } from '@/lib/auth';

class RegistrationClosed extends Error {}
class EmailTaken extends Error {}

/** Signup = create clinic (tenant) + owner user in one transaction. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body) return bad('بيانات غير صالحة');
  const { name, email, password, clinicName, specialty, phone } = body;
  if (!required(name) || !required(clinicName)) return bad('الاسم واسم العيادة مطلوبان');
  if (!isEmail(email)) return bad('بريد إلكتروني غير صالح');
  const pwIssue = passwordIssue(password);
  if (pwIssue) return bad(pwIssue);

  // One activation per deployed copy — the buyer sets up once.
  //
  // The check and the insert are in one transaction holding a lock, because a
  // check-then-insert is not a guard: two people pressing «إنشاء العيادة» at the
  // same moment both read an empty database and both create an owner. That is the
  // same shape of failure as a shell guard whose exit status comes from the wrong
  // command in the pipe — the guard looks present and cannot do its job.
  const passwordHash = await hashPassword(password);
  let result: { user: any; clinic: any };
  try {
    result = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(918273645)`;
      const activated = await tx.clinic.findFirst({ select: { id: true } });
      if (activated) throw new RegistrationClosed();
      const taken = await tx.user.findUnique({ where: { email }, select: { id: true } });
      if (taken) throw new EmailTaken();
      const clinic = await tx.clinic.create({
        data: { name: clinicName, specialty: specialty || null, phone: phone || null },
      });
      const user = await tx.user.create({
        data: { email, name, passwordHash, role: 'OWNER', clinicId: clinic.id },
      });
      return { user, clinic };
    });
  } catch (e) {
    if (e instanceof RegistrationClosed) return bad('النظام مفعل بالفعل — سجل دخولك', 403);
    if (e instanceof EmailTaken) return bad('هذا البريد مسجل بالفعل — سجل الدخول');
    throw e;
  }

  const token = await signSessionToken({
    userId: result.user.id, clinicId: result.clinic.id,
    email: result.user.email, role: result.user.role, sv: result.user.sessionVersion,
  });
  const res = ok({ id: result.user.id });
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
  return res;
}
