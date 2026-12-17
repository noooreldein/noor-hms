/**
 * A discount on a bill: an amount, a reason and a person.
 *
 * Refused once money has been taken against the bill, because the receipt in the patient's hand
 * was issued against the old total.
 */
import { NextRequest } from 'next/server';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { prisma } from '@/lib/db';
import { applyDiscount, invoiceDetail } from '@/lib/lab/billing';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (session.role === 'ASSISTANT') return bad('الخصم لمدير المعمل أو الطبيب', 403);

  const body = await req.json().catch(() => ({}));
  const person = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } });
  try {
    const invoice = await applyDiscount(session.clinicId!, params.id, {
      amountMinor: Number(body?.amountMinor ?? 0),
      reason: body?.reason ? String(body.reason) : null,
      byId: session.userId,
      byName: person?.name ?? null,
    });
    await recordAudit({
      clinicId: session.clinicId!,
      actor: userActor(session),
      action: 'UPDATE',
      entity: 'LabInvoice',
      entityId: invoice.id,
      after: { discountMinor: invoice.discountMinor, discountReason: invoice.discountReason, totalMinor: invoice.totalMinor },
      ...requestMeta(req),
    });
    return ok({ invoice: await invoiceDetail(session.clinicId!, invoice.id) });
  } catch (e: any) {
    return bad(e?.message ?? 'مش قادر أحط الخصم');
  }
}
