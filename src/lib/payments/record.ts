/**
 * Recording and voiding payments.
 *
 * Two desks can take money for the same invoice at the same second. The invoice
 * row is locked for the duration of the write (`SELECT … FOR UPDATE`), the
 * balance is recomputed from the payments that are still valid, and the cached
 * `paidMinor`/`status` on the invoice are written in the same transaction. The
 * payments table is the source of truth for every report; the invoice columns
 * only exist so a list screen does not have to sum them on every row.
 */
import type { Invoice, InvoiceStatus, Payment, PaymentMethod, Prisma } from '@prisma/client';
import { prisma } from '../db';
import { nextReceiptNumber } from '../invoice-number';
import { resolveProvider } from './provider';
import { amountRun } from '@/lib/money';

export class PaymentError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'PaymentError';
  }
}

export interface RecordPaymentInput {
  clinicId: string;
  invoiceId: string;
  amountMinor: number;
  method: PaymentMethod;
  /** Cash handed over, when the desk recorded it. */
  tenderedMinor?: number | null;
  reference?: string | null;
  note?: string | null;
  receivedById?: string | null;
  /** Defaults to now; set only when back-dating a payment taken earlier. */
  receivedAt?: Date;
}

interface LockedInvoice {
  id: string;
  totalMinor: number;
  paidMinor: number;
  payerPaidMinor: number | null;
  patientId: string;
  doctorId: string | null;
}

async function lockInvoice(tx: Prisma.TransactionClient, clinicId: string, invoiceId: string): Promise<LockedInvoice> {
  const rows = await tx.$queryRaw<LockedInvoice[]>`
    SELECT "id", "totalMinor", "paidMinor", "payerPaidMinor", "patientId", "doctorId"
      FROM "Invoice"
     WHERE "id" = ${invoiceId} AND "clinicId" = ${clinicId} AND "deletedAt" IS NULL
       FOR UPDATE`;
  const invoice = rows[0];
  if (!invoice) throw new PaymentError('الفاتورة غير موجودة', 404);
  return invoice;
}

import { outstandingOf, statusOf as invoiceStatusOf } from '@/lib/invoice-status';

/** Recompute the cached paid amount and status from the live payments. */
export async function recomputeInvoice(
  tx: Prisma.TransactionClient,
  invoiceId: string,
): Promise<{ paidMinor: number; status: InvoiceStatus }> {
  const invoice = await tx.invoice.findUnique({
    where: { id: invoiceId },
    select: { totalMinor: true, payerPaidMinor: true },
  });
  if (!invoice) throw new PaymentError('الفاتورة غير موجودة', 404);
  const aggregate = await tx.payment.aggregate({
    where: { invoiceId, voidedAt: null },
    _sum: { amountMinor: true },
  });
  const paidMinor = aggregate._sum.amountMinor ?? 0;
  // a company's settled share counts toward «paid» as much as the patient's money
  const status = invoiceStatusOf({ totalMinor: invoice.totalMinor, paidMinor, payerPaidMinor: invoice.payerPaidMinor }) as InvoiceStatus;
  await tx.invoice.update({ where: { id: invoiceId }, data: { paidMinor, status } });
  return { paidMinor, status };
}

/** Take one payment against an invoice. Partial payments are allowed. */
export async function recordPayment(input: RecordPaymentInput): Promise<{ payment: Payment; invoice: Invoice }> {
  const amountMinor = Math.round(Number(input.amountMinor));
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new PaymentError('المبلغ لازم يكون أكبر من صفر');
  }

  const tenderedMinor =
    input.tenderedMinor == null ? null : Math.round(Number(input.tenderedMinor));
  if (tenderedMinor != null && tenderedMinor < 0) {
    throw new PaymentError('المبلغ المستلم ما ينفعش يكون سالب');
  }
  if (tenderedMinor != null && tenderedMinor < amountMinor) {
    throw new PaymentError('المبلغ المستلم أقل من قيمة الدفعة');
  }

  // The provider authorises before any row is written: a gateway that refuses
  // must not leave a payment behind, and holding a row lock across a network
  // call would block the other desk.
  const provider = resolveProvider(input.method);
  const charge = await provider.charge({
    clinicId: input.clinicId,
    invoiceId: input.invoiceId,
    amountMinor,
    method: input.method,
    reference: input.reference ?? null,
    note: input.note ?? null,
    tenderedMinor,
  });
  if (!charge.ok) throw new PaymentError(charge.error, 402);

  const receivedAt = input.receivedAt ?? new Date();

  return prisma.$transaction(async tx => {
    const invoice = await lockInvoice(tx, input.clinicId, input.invoiceId);
    // the payer's settled share is money against this invoice too, so the desk
    // cannot collect a balance the payer already covered
    const balance = outstandingOf(invoice);
    if (balance <= 0) throw new PaymentError('الفاتورة مسددة بالكامل');
    if (amountMinor > balance) {
      throw new PaymentError(
        `المبلغ أكبر من المتبقي على الفاتورة (${amountRun(balance)})`,
      );
    }

    const receiptNumber = await nextReceiptNumber(tx, input.clinicId, receivedAt.getFullYear());
    const payment = await tx.payment.create({
      data: {
        clinicId: input.clinicId,
        invoiceId: invoice.id,
        patientId: invoice.patientId,
        doctorId: invoice.doctorId,
        receiptNumber,
        method: input.method,
        amountMinor,
        tenderedMinor,
        changeMinor: tenderedMinor == null ? null : tenderedMinor - amountMinor,
        reference: charge.providerRef,
        note: input.note ?? null,
        provider: charge.provider,
        receivedById: input.receivedById ?? null,
        receivedAt,
      },
    });

    const paidMinor = invoice.paidMinor + amountMinor;
    const updated = await tx.invoice.update({
      where: { id: invoice.id },
      // the cached status comes from the one rule that counts both sides of the
      // money — a local copy that counted only the patient's share would flip an
      // invoice the payer had already settled back to PARTIAL
      data: {
        paidMinor,
        status: invoiceStatusOf({
          totalMinor: invoice.totalMinor,
          paidMinor,
          payerPaidMinor: invoice.payerPaidMinor,
        }) as InvoiceStatus,
      },
    });
    return { payment, invoice: updated };
  });
}

export interface VoidPaymentInput {
  clinicId: string;
  paymentId: string;
  voidedById?: string | null;
  reason?: string | null;
}

/**
 * Void a payment. The row stays (money that moved and came back is history);
 * `voidedAt` takes it out of every balance and report.
 */
export async function voidPayment(input: VoidPaymentInput): Promise<{ payment: Payment; invoice: Invoice }> {
  return prisma.$transaction(async tx => {
    const existing = await tx.payment.findFirst({
      where: { id: input.paymentId, clinicId: input.clinicId },
    });
    if (!existing) throw new PaymentError('الدفعة غير موجودة', 404);
    if (existing.voidedAt) throw new PaymentError('الدفعة ملغية بالفعل');

    await lockInvoice(tx, input.clinicId, existing.invoiceId);

    const payment = await tx.payment.update({
      where: { id: existing.id },
      data: {
        voidedAt: new Date(),
        voidedById: input.voidedById ?? null,
        voidReason: input.reason?.trim() || null,
      },
    });
    await recomputeInvoice(tx, existing.invoiceId);
    const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: existing.invoiceId } });
    return { payment, invoice };
  });
}
