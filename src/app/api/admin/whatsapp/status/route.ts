/**
 * What the settings screen shows about WhatsApp: which sender the clinic chose,
 * whether the number is linked right now, the pairing code or QR while it is
 * being linked, and the last thing that went wrong.
 *
 * The live socket is the source of truth while this process holds it; the stored
 * link row covers a restart. Both feed the same answer so the badge cannot claim
 * a connection that is not there.
 */
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { ok } from '@/lib/api';
import { WA_DEMO_MODE } from '@/lib/whatsapp';
import { whatsappManager } from '@/lib/whatsapp/baileys-socket';
import QRCode from 'qrcode';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const { session, error } = await requireSession();
  if (error) return error;

  const clinicId = session.clinicId!;
  const clinic = await prisma.clinic.findUnique({ where: { id: clinicId } });
  const manager = whatsappManager();
  const link = await manager.status(clinicId);

  // a linked number should come back on its own after a restart or a drop
  if (clinic?.waProvider === 'BAILEYS' && link.status !== 'CONNECTED' && link.status !== 'LOGGED_OUT') {
    void manager.ensure(clinicId).catch(() => {});
  }

  const [outbox, inbound] = await Promise.all([
    prisma.whatsAppLog.findMany({
      where: { clinicId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 20,
    }),
    prisma.whatsAppInbound.findMany({
      where: { clinicId },
      orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
      take: 20,
    }),
  ]);
  const patientIds = [...new Set(inbound.map(m => m.patientId).filter(Boolean))] as string[];
  const patients = patientIds.length
    ? await prisma.patient.findMany({ where: { id: { in: patientIds } }, select: { id: true, name: true } })
    : [];
  const names = new Map(patients.map(p => [p.id, p.name]));

  // the QR is drawn here: the page only ever renders an image, and the payload
  // never has to be trusted to a browser library
  const qr = link.qr && link.status !== 'CONNECTED'
    ? await QRCode.toDataURL(link.qr, { margin: 1, width: 260 }).catch(() => null)
    : null;

  return ok({
    provider: clinic?.waProvider ?? 'NONE',
    connected: !!clinic?.waConnectedAt,
    phone: clinic?.waPhone ?? link.phone ?? null,
    phoneNumberId: clinic?.waPhoneNumberId ?? null,
    status: link.status,
    pairingCode: link.status === 'CONNECTED' ? null : link.pairingCode,
    qr,
    error: link.error ?? clinic?.waLastError ?? null,
    demoMode: WA_DEMO_MODE(clinic),
    metaConfigured: !!process.env.WA_META_TOKEN,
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
