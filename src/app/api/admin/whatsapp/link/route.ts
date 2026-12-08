/**
 * Link the clinic's own WhatsApp number, the way a phone links a device.
 *
 * The number is the clinic's, not ours: it becomes a linked device on that
 * account, so the clinic keeps its chats and its number. WhatsApp issues an
 * 8-character pairing code (or a QR, whichever the screen shows), and once the
 * clinic types it on its phone the socket opens.
 *
 * The code is not in the response by design — WhatsApp hands it over a moment
 * after the socket is up, so this waits briefly and otherwise lets the screen
 * poll /status for it.
 */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { isValidEgyptianPhone, toE164 } from '@/lib/whatsapp';
import { whatsappManager } from '@/lib/whatsapp/baileys-socket';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role !== 'OWNER') return bad('فقط المالك يمكنه ربط الواتساب', 403);

  const { phone } = await req.json().catch(() => ({}));
  if (!phone || !isValidEgyptianPhone(phone)) return bad('رقم موبايل مصري غير صالح (01xxxxxxxxx)');
  const e164 = toE164(phone);

  const manager = whatsappManager();
  const clinicId = session.clinicId!;

  try {
    await manager.link(clinicId, e164);
  } catch (e: any) {
    return bad(e?.message ?? 'تعذر بدء الربط بواتساب', 400);
  }

  await prisma.clinic.update({
    where: { id: clinicId },
    data: { waProvider: 'BAILEYS', waPhone: e164 },
  });

  // WhatsApp answers with the code a moment later; if it is quick, the screen
  // gets it in this response, and if not it polls status.
  await manager.waitFor(clinicId, c => !!c.code || c.status === 'CONNECTED', 10_000);
  return ok(await manager.status(clinicId));
}
