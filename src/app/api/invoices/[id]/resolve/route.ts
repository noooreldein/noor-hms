import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { recordAudit, requestMeta, userActor } from '@/lib/audit';
import { coveredMinor } from '@/lib/invoice-status';

/**
 * The decision a cancelled visit left behind.
 *
 * Two outcomes, both explicit and both recorded:
 *  - VOID, allowed only when nothing has been received on the invoice. The invoice leaves
 *    receivables and stays in the list as «ملغية».
 *  - CREDIT_NOTE, for the case where money was taken. The credit note itself is not built,
 *    so this records the intent: the balance stays on the invoice, it stops being money to
 *    chase, and it appears on the list of invoices waiting for a credit note. A button that
 *    pretended to settle would be worse than one that says what it cannot do yet.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const clinicId = session.clinicId!;
  const invoice = await prisma.invoice.findFirst({
    where: { id: params.id, clinicId, ...NOT_DELETED },
  });
  if (!invoice) return bad('الفاتورة غير موجودة', 404);
  if (!invoice.visitCancelledAt) return bad('هذه الفاتورة لزيارة حضرها المريض — لا قرار مطلوب', 409);
  if (invoice.resolutionKind) return bad('حُسمت هذه الفاتورة من قبل', 409);

  const body = await req.json().catch(() => null);
  const kind = body?.kind === 'VOID' ? 'VOID' : body?.kind === 'CREDIT_NOTE' ? 'CREDIT_NOTE' : null;
  if (!kind) return bad('اختر قرار الفاتورة');

  const received = coveredMinor(invoice);
  if (kind === 'VOID' && received > 0) {
    return bad('عليها مبلغ محصَّل — تحتاج الفاتورة إلى إشعار دائن لا إلغاء', 409);
  }

  const note = body?.note ? String(body.note).slice(0, 500) : null;
  const updated = await prisma.invoice.update({
    where: { id: invoice.id },
    data: { resolutionKind: kind, resolvedAt: new Date(), resolvedById: session.userId, resolutionNote: note },
  });

  await recordAudit({
    clinicId,
    actor: userActor(session),
    action: 'UPDATE',
    entity: 'Invoice',
    entityId: invoice.id,
    patientId: invoice.patientId,
    before: { resolutionKind: null, resolutionNote: null } as never,
    after: { resolutionKind: kind, resolutionNote: note } as never,
    ...requestMeta(req),
  });

  return ok(updated);
}
