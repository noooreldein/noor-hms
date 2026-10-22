import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { hashPassword } from '@/lib/password';
import { isEmail, passwordIssue, required } from '@/lib/validation';

/** Owner invites a team member by creating their account inside the clinic. */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role !== 'OWNER') return bad('فقط المالك يمكنه إضافة أعضاء', 403);
  const body = await req.json().catch(() => null);
  if (!body || !required(body.name) || !isEmail(body.email)) return bad('الاسم والبريد مطلوبان');
  const pwIssue = passwordIssue(body.password);
  if (pwIssue) return bad(pwIssue);
  if (body.role !== 'DOCTOR' && body.role !== 'ASSISTANT') return bad('الدور غير صالح');

  const exists = await prisma.user.findUnique({ where: { email: body.email } });
  if (exists) return bad('هذا البريد مستخدم بالفعل');

  const user = await prisma.user.create({
    data: {
      name: body.name, email: body.email,
      passwordHash: await hashPassword(body.password),
      role: body.role, clinicId: session.clinicId!,
    },
    select: { id: true, name: true, email: true, role: true },
  });
  return ok(user);
}
