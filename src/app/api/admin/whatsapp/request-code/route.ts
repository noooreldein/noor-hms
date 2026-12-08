import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import {
  generatePairingCode, hashPairingCode, isValidEgyptianPhone, sendWhatsApp, toE164,
} from '@/lib/whatsapp';

/** Step 1 of pairing: clinic enters their WhatsApp number → code is sent to it. */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role !== 'OWNER') return bad('فقط المالك يمكنه ربط الواتساب', 403);

  const { phone } = await req.json().catch(() => ({}));
  if (!phone || !isValidEgyptianPhone(phone)) return bad('رقم موبايل مصري غير صالح (01xxxxxxxxx)');

  const code = generatePairingCode();
  await prisma.clinic.update({
    where: { id: session.clinicId! },
    data: {
      waPhone: toE164(phone),
      waCodeHash: hashPairingCode(code),
      waCodeExp: new Date(Date.now() + 10 * 60 * 1000),
      waConnectedAt: null,
    },
  });

  const res = await sendWhatsApp(
    session.clinicId!, toE164(phone), 'PAIRING',
    `كود اقتران واتساب لنظام Noor HMS: ${code}\n(صالح لمدة 10 دقائق — لا تشاركه مع أحد)`,
  );

  // demo mode: surface the code in the UI so the flow is completable without a gateway
  return ok({ sent: res.status === 'SENT', ...(res.demo && { demoCode: code }) });
}
