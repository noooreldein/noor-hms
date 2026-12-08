/**
 * Unlink the clinic's number.
 *
 * This removes the device from the clinic's WhatsApp (the way "log out" does on
 * a phone) and deletes the stored session, so the number is free to be linked
 * again and nothing is left behind that could keep sending.
 */
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { whatsappManager } from '@/lib/whatsapp/baileys-socket';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role !== 'OWNER') return bad('فقط المالك يمكنه فصل الواتساب', 403);

  const clinicId = session.clinicId!;
  await whatsappManager().unlink(clinicId);

  await prisma.clinic.update({
    where: { id: clinicId },
    data: { waProvider: 'NONE', waPhone: null, waPhoneNumberId: null, waConnectedAt: null, waLastError: null },
  });

  return ok({ connected: false });
}
