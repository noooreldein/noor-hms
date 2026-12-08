/**
 * Choose how this clinic sends: the Meta Cloud API with a phone number id, the
 * clinic's own number linked through the settings screen (Baileys), or nothing
 * at all, which records messages without sending them.
 *
 * Meta needs an id because an inbound webhook names the number, never the
 * clinic; two clinics cannot share one.
 */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { whatsappManager } from '@/lib/whatsapp/baileys-socket';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role !== 'OWNER') return bad('فقط المالك يمكنه تغيير مزود الواتساب', 403);

  const clinicId = session.clinicId!;
  const body = await req.json().catch(() => ({}));
  const provider = String(body.provider ?? '').toUpperCase();

  if (provider === 'META') {
    const phoneNumberId = String(body.phoneNumberId ?? '').trim();
    if (!phoneNumberId) return bad('رقم الواتساب لدى Meta مطلوب');
    const taken = await prisma.clinic.findFirst({
      where: { waPhoneNumberId: phoneNumberId, NOT: { id: clinicId } },
      select: { id: true },
    });
    if (taken) return bad('رقم Meta ده مسجل لعيادة تانية', 409);
    await prisma.clinic.update({
      where: { id: clinicId },
      data: { waProvider: 'META', waPhoneNumberId: phoneNumberId, waLastError: null },
    });
    return ok({ provider: 'META', phoneNumberId });
  }

  if (provider === 'BAILEYS') {
    const link = await whatsappManager().status(clinicId);
    if (link.status !== 'CONNECTED') return bad('اربط رقم العيادة الأول من نفس الشاشة', 400);
    await prisma.clinic.update({ where: { id: clinicId }, data: { waProvider: 'BAILEYS' } });
    return ok({ provider: 'BAILEYS' });
  }

  if (provider === 'NONE') {
    await prisma.clinic.update({
      where: { id: clinicId },
      data: { waProvider: 'NONE', waPhoneNumberId: null },
    });
    return ok({ provider: 'NONE' });
  }

  return bad('مزود واتساب غير معروف');
}
