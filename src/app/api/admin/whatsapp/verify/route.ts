import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { hashPairingCode } from '@/lib/whatsapp';

/** Step 2 of pairing: clinic enters the code they received → number connected. */
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role !== 'OWNER') return bad('فقط المالك يمكنه ربط الواتساب', 403);

  const { code } = await req.json().catch(() => ({}));
  if (!code) return bad('أدخل كود الاقتران');

  const clinic = await prisma.clinic.findUnique({ where: { id: session.clinicId! } });
  if (!clinic?.waCodeHash || !clinic.waCodeExp) return bad('اطلب كود اقتران أولاً');
  if (clinic.waCodeExp < new Date()) return bad('انتهت صلاحية الكود — اطلب كود جديد');
  if (hashPairingCode(String(code)) !== clinic.waCodeHash) return bad('الكود غير صحيح');

  await prisma.clinic.update({
    where: { id: clinic.id },
    data: { waConnectedAt: new Date(), waCodeHash: null, waCodeExp: null },
  });
  return ok({ connected: true });
}
