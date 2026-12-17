import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { outstandingOf } from '@/lib/invoice-status';
import { requireSession } from '@/lib/auth';
import { bad, minorFromBody, ok, pageEnvelope, readPage } from '@/lib/api';
import { NOT_DELETED } from '@/lib/soft-delete';
import { pickAuditFields, recordAudit, requestMeta, userActor } from '@/lib/audit';
import { PaymentError, recordPayment } from '@/lib/payments/record';
import { DRAWER_AWAITING_MESSAGE, DRAWER_CLOSED_MESSAGE, drawerState } from '@/lib/cash';
import { describeProviders } from '@/lib/payments/provider';
import { PAYMENT_METHODS } from '@/lib/reports';

const isMethod = (value: unknown): value is (typeof PAYMENT_METHODS)[number] =>
  typeof value === 'string' && (PAYMENT_METHODS as string[]).includes(value);

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const page = readPage(req, 100);

  const invoice = await prisma.invoice.findFirst({
    where: { id: params.id, clinicId: cid, ...NOT_DELETED },
    select: { id: true },
  });
  if (!invoice) return bad('الفاتورة غير موجودة', 404);

  const where = { clinicId: cid, invoiceId: invoice.id };
  const [rows, total] = await Promise.all([
    prisma.payment.findMany({
      where, orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }], skip: page.skip, take: page.take,
    }),
    prisma.payment.count({ where }),
  ]);

  return ok({
    ...pageEnvelope(rows, total, page),
    providers: describeProviders(),
  });
}

/** Take a payment (partial or full) against this invoice. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { session, error } = await requireSession();
  if (error) return error;
  const cid = session.clinicId!;
  const body = await req.json().catch(() => null);
  if (!body) return bad('بيانات الدفعة مطلوبة');

  const amount = minorFromBody(body, 'amountMinor', 'amount');
  if (!amount.ok) return bad(amount.error);
  const tendered = minorFromBody(body, 'tenderedMinor', 'tendered');
  if (!tendered.ok) return bad(tendered.error);
  const method = body.method ?? 'CASH';
  if (!isMethod(method)) return bad('طريقة دفع غير صالحة');

  // whose invoice this is comes first: another clinic asking about an invoice that is not theirs must
  // learn nothing from the answer, and «the drawer is closed» is an answer about this clinic's desk
  const owned = await prisma.invoice.findFirst({
    where: { id: params.id, clinicId: cid, ...NOT_DELETED },
    select: { id: true },
  });
  if (!owned) return bad('الفاتورة غير موجودة', 404);

  // money cannot be taken at a drawer that is not open: counting a drawer at the
  // end of the night means nothing if there was never a moment it started
  if (method === 'CASH') {
    const drawer = await drawerState(cid, session.userId);
    if (drawer === 'awaiting_handover') return bad(DRAWER_AWAITING_MESSAGE, 409);
    if (drawer !== 'open') return bad(DRAWER_CLOSED_MESSAGE, 409);
  }

  try {
    const { payment, invoice } = await recordPayment({
      clinicId: cid,
      invoiceId: params.id,
      amountMinor: amount.minor,
      method,
      tenderedMinor: tendered.minor > 0 ? tendered.minor : null,
      reference: body.reference ?? null,
      note: body.note ?? null,
      receivedById: session.userId,
    });

    await recordAudit({
      clinicId: cid,
      actor: userActor(session),
      action: 'CREATE',
      entity: 'Payment',
      entityId: payment.id,
      patientId: payment.patientId,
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
