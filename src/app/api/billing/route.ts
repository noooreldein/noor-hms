import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { planOf } from '@/lib/plans';

/** Subscription state for the billing page. */
export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinic = await prisma.clinic.findUnique({ where: { id: session.clinicId! } });
  if (!clinic) return bad('العيادة غير موجودة', 404);

  const [doctors, patients, prescriptions] = await Promise.all([
    prisma.doctor.count({ where: { clinicId: clinic.id } }),
    prisma.patient.count({ where: { clinicId: clinic.id } }),
    prisma.prescription.count({ where: { clinicId: clinic.id } }),
  ]);

  return ok({
    plan: clinic.plan,
    status: clinic.subscriptionStatus,
    trialEndsAt: clinic.trialEndsAt,
    usage: { doctors, patients, prescriptions },
    limits: planOf(clinic.plan).limits,
  });
}
