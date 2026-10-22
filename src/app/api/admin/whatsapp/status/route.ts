import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { WA_DEMO_MODE } from '@/lib/whatsapp';

export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinic = await prisma.clinic.findUnique({ where: { id: session.clinicId! } });
  const outbox = await prisma.whatsAppLog.findMany({
    where: { clinicId: session.clinicId! },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  return ok({
    connected: !!clinic?.waConnectedAt,
    phone: clinic?.waPhone,
    demoMode: WA_DEMO_MODE(),
    outbox,
  });
}
