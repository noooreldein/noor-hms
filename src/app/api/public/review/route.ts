import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { bad, ok } from '@/lib/api';

/** Public review acceptance via one-time token link (sent on WhatsApp). */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const stars = Number(body?.stars);
  if (!body?.token || !Number.isInteger(stars) || stars < 1 || stars > 5) {
    return bad('تقييم غير صالح');
  }

  const appointment = await prisma.appointment.findUnique({
    where: { reviewToken: body.token, deletedAt: null },
    include: { doctor: true, patient: true },
  });
  if (!appointment) return bad('رابط التقييم غير صالح أو مستخدم من قبل', 404);

  const patientUserId = appointment.patient.patientUserId;
  if (!patientUserId) return bad('لا يمكن تقييم هذا الموعد', 400);

  const review = await prisma.review.upsert({
    where: { doctorId_patientUserId: { doctorId: appointment.doctorId, patientUserId } },
    create: {
      clinicId: appointment.clinicId, doctorId: appointment.doctorId,
      patientUserId, stars, comment: body.comment || null,
    },
    update: { stars, comment: body.comment || null },
  });

  // burn the token (one-time link)
  await prisma.appointment.update({ where: { id: appointment.id }, data: { reviewToken: null } });
  return ok({ done: true, doctor: appointment.doctor.name });
}
