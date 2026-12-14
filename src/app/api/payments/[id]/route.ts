import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { outstandingOf } from '@/lib/invoice-status';
import { requireSession } from '@/lib/auth';
import { bad, ok } from '@/lib/api';
import { pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { canDelete } from '@/lib/permissions';
import { PaymentError, voidPayment } from '@/lib/payments/record';

/**
 * Void a payment. The row stays — money that moved and came back is history —
 * and every balance and report stops counting it.
 */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  if (!canDelete(session.role, 'invoice')) {
    return bad('إلغاء الدفعات مسموح للمالك والطبيب فقط', 403);
  }
  const body = await req.json().catch(() => ({}));

  const existing = await prisma.payment.findFirst({
    where: { id: params.id, clinicId: session.clinicId! },
  });
  if (!existing) return bad('الدفعة غير موجودة', 404);

  try {
    const { payment, invoice } = await voidPayment({
      clinicId: session.clinicId!,
      paymentId: params.id,
      voidedById: session.userId,
      reason: body.reason ?? null,
    });

    await recordAudit({
      clinicId: session.clinicId!,
      actor: userActor(session),
      action: 'DELETE',
      entity: 'Payment',
      entityId: payment.id,
      patientId: payment.patientId,
      before: pickAuditFields('Payment', existing as unknown as Record<string, unknown>),
      after: pickAuditFields('Payment', payment as unknown as Record<string, unknown>),
      ...requestMeta(req),
    });

    return ok({
      payment,
      invoice: {
        id: invoice.id, status: invoice.status,
        totalMinor: invoice.totalMinor, paidMinor: invoice.paidMinor,
        balanceMinor: outstandingOf(invoice),
      },
    });
  } catch (error) {
    if (error instanceof PaymentError) return bad(error.message, error.status);
    throw error;
  }
}
