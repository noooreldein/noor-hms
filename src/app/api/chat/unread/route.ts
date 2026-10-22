import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { requirePatient } from '@/lib/patient-auth';
import { ok } from '@/lib/api';

/** Unread badge count for the current user (clinic or patient). */
export async function GET() {
  const clinic = (await requireSession()).session ?? null;
  const patient = (await requirePatient()).session ?? null;
  if (!clinic && !patient) return Response.json({ error: 'غير مصرح' }, { status: 401 });

  const threads = await prisma.chatThread.findMany({
    where: clinic ? { clinicId: clinic.clinicId! } : { patientUserId: patient!.userId },
    select: { id: true },
  });

  const unread = await prisma.chatMessage.count({
    where: {
      threadId: { in: threads.map(t => t.id) },
      senderType: clinic ? 'PATIENT' : 'DOCTOR',
      readAt: null,
    },
  });
  return ok({ unread });
}
