import { prisma } from '@/lib/db';
import { requirePatient } from '@/lib/patient-auth';
import { ok, bad } from '@/lib/api';

export async function GET() {
  const { session, error } = await requirePatient();
  if (error) return error;
  const me = await prisma.patientUser.findUnique({
    where: { id: session.userId },
    select: {
      id: true, name: true, email: true, phone: true, gender: true, birthDate: true,
      emailVerifiedAt: true,
    },
  });
  if (!me) return bad('الحساب غير موجود', 404);
  const { emailVerifiedAt, ...rest } = me;
  return ok({ ...rest, emailVerified: !!emailVerifiedAt });
}
