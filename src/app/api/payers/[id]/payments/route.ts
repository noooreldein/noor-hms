import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { reallocatePayer } from '@/lib/payers';

/** A payment from the company or insurer, recorded against the payer only. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('المساعد مش مسموح له يسجل تحويلات الجهات', 403);
  const clinicId = session.clinicId!;
  const payer = await prisma.payer.findFirst({ where: { id: params.id, clinicId } });
  if (!payer) return bad('جهة التحمل غير موجودة', 404);

  const body = await req.json().catch(() => null);
  const amountMinor = Math.trunc(Number(body?.amountMinor ?? 0));
  if (!Number.isFinite(amountMinor) || amountMinor <= 0) return bad('المبلغ لازم يكون أكبر من صفر');

  const payment = await prisma.payerPayment.create({
    data: {
      clinicId, payerId: payer.id, amountMinor,
      method: ['TRANSFER', 'CASH', 'CARD', 'OTHER'].includes(body?.method) ? body.method : 'TRANSFER',
      reference: body?.reference ? String(body.reference) : null,
      note: body?.note ? String(body.note) : null,
      createdById: session.userId,
    },
  });
  // the transfer settles this payer's invoices oldest first, and each invoice's
  // status follows the money that has actually arrived
  const allocation = await reallocatePayer(clinicId, payer.id);
  return ok({ payment, allocation });
}
