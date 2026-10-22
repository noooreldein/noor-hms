import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { requirePatient } from '@/lib/patient-auth';
import { ok } from '@/lib/api';

interface ThreadDTO {
  id: string; doctor: string; specialty: string; clinic: string;
  patient: string; lastMessageAt: Date; unread: number; preview: string;
}

/** Inbox for whoever asks — clinic staff or patient. */
export async function GET(req: NextRequest) {
  const after = req.nextUrl.searchParams.get('after');

  const [clinic, patient] = await Promise.all([
    (async () => (await requireSession()).session ?? null)(),
    (async () => (await requirePatient()).session ?? null)(),
  ]);

  if (!clinic && !patient) return Response.json({ error: 'غير مصرح' }, { status: 401 });

  const threads = await prisma.chatThread.findMany({
    where: clinic
      ? { clinicId: clinic.clinicId! }
      : { patientUserId: patient!.userId },
    include: {
      doctor: { select: { name: true, specialty: true, clinic: { select: { name: true } } } },
      patientUser: { select: { name: true } },
      messages: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
    orderBy: { lastMessageAt: 'desc' },
  });

  const out: ThreadDTO[] = [];
  for (const t of threads) {
    const unread = await prisma.chatMessage.count({
      where: {
        threadId: t.id,
        senderType: clinic ? 'PATIENT' : 'DOCTOR',
        readAt: null,
      },
    });
    out.push({
      id: t.id,
      doctor: t.doctor.name, specialty: t.doctor.specialty, clinic: t.doctor.clinic.name,
      patient: t.patientUser.name,
      lastMessageAt: t.lastMessageAt,
      unread,
      preview: t.messages[0]?.body?.slice(0, 60) ?? '',
    });
  }
  void after;
  return ok(out);
}
