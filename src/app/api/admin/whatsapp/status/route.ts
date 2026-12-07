import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { WA_DEMO_MODE } from '@/lib/whatsapp';

export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinic = await prisma.clinic.findUnique({ where: { id: session.clinicId! } });
  const [outbox, inbound] = await Promise.all([
    prisma.whatsAppLog.findMany({
      where: { clinicId: session.clinicId! },
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),
    prisma.whatsAppInbound.findMany({
      where: { clinicId: session.clinicId! },
      orderBy: { receivedAt: 'desc' },
      take: 20,
    }),
  ]);
  const patientIds = [...new Set(inbound.map(m => m.patientId).filter(Boolean))] as string[];
  const patients = patientIds.length
    ? await prisma.patient.findMany({ where: { id: { in: patientIds } }, select: { id: true, name: true } })
    : [];
  const names = new Map(patients.map(p => [p.id, p.name]));

  return ok({
    connected: !!clinic?.waConnectedAt,
    phone: clinic?.waPhone,
    phoneNumberId: clinic?.waPhoneNumberId ?? null,
    demoMode: WA_DEMO_MODE(),
    outbox,
    inbound: inbound.map(m => ({
      id: m.id,
      fromPhone: m.fromPhone,
      patient: m.patientId ? names.get(m.patientId) ?? null : null,
      body: m.body,
      receivedAt: m.receivedAt,
      handledAt: m.handledAt,
    })),
  });
}
