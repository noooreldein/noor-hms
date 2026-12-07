import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requirePatient } from '@/lib/patient-auth';
import { bad, ok } from '@/lib/api';

/** Rate a doctor I actually visited — verified against completed appointments. */
export async function POST(req: NextRequest) {
  const { session, error } = await requirePatient();
  if (error) return error;
  const body = await req.json().catch(() => null);
  const stars = Number(body?.stars);
  if (!body?.doctorId || !Number.isInteger(stars) || stars < 1 || stars > 5) {
    return bad('التقييم من ١ إلى ٥');
  }

  const doctor = await prisma.doctor.findUnique({ where: { id: body.doctorId } });
  if (!doctor) return bad('الطبيب غير موجود', 404);

  const visited = await prisma.appointment.findFirst({
    where: {
      doctorId: body.doctorId,
      status: 'COMPLETED',
      deletedAt: null,
      patient: { patientUserId: session.userId, deletedAt: null },
    },
  });
  if (!visited) return bad('يمكنك تقييم طبيب زرته فقط');

  const review = await prisma.review.upsert({
    where: { doctorId_patientUserId: { doctorId: body.doctorId, patientUserId: session.userId } },
    create: {
      clinicId: doctor.clinicId, doctorId: body.doctorId,
      patientUserId: session.userId, stars, comment: body.comment || null,
    },
    update: { stars, comment: body.comment || null },
  });
  return ok(review);
}
