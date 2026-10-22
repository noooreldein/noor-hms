import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requirePatient } from '@/lib/patient-auth';
import { bad, ok } from '@/lib/api';

/** Cancel my own appointment (ownership re-verified). */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requirePatient();
  if (error) return error;
  const appt = await prisma.appointment.findFirst({
    where: { id: params.id, patient: { patientUserId: session.userId } },
  });
  if (!appt) return bad('الموعد غير موجود', 404);
  if (appt.status !== 'SCHEDULED') return bad('لا يمكن تعديل موعد منتهي');
  const updated = await prisma.appointment.update({
    where: { id: params.id }, data: { status: 'CANCELLED' },
  });
  return ok(updated);
}
