/**
 * Send one real message, so a clinic can see the link work instead of trusting a
 * green badge. It goes through the same pipeline as every other message, which
 * means it also lands in the outbox with the provider's id or its error.
 */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { sendWhatsApp, toE164 } from '@/lib/whatsapp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;

  const clinic = await prisma.clinic.findUnique({ where: { id: session.clinicId! } });
  if (!clinic) return bad('العيادة غير موجودة', 404);
  if (clinic.waProvider === 'NONE') {
    return bad('لم يُختر مزود واتساب — اربط رقم العيادة أولاً', 400);
  }

  const body = await req.json().catch(() => ({}));
  const to = body?.to ? toE164(String(body.to)) : clinic.waPhone;
  if (!to) return bad('لا يوجد رقم للإرسال — اكتب رقماً أو اربط رقم العيادة', 400);

  const res = await sendWhatsApp(
    clinic.id,
    to,
    'TEST',
    '✅ رسالة تجريبية من مدار HMS — ربط الواتساب يعمل بنجاح.',
  );
  return ok(res);
}
