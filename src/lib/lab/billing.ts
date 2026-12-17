/**
 * What a lab order costs, who pays it, and what was actually collected.
 *
 * Three rules hold this module together, and every screen is a view of them:
 *
 * 1. The bill is the quote. An invoice is created in the same transaction as the order and its
 *    total is the order's total — the lines' prices plus the home visit — so the number the desk
 *    said out loud is the number the patient owes. Nothing re-derives a total from the catalogue
 *    after the fact.
 * 2. The split always adds up. Whatever a company or an insurer covers, the patient's share plus
 *    the payer's share equals the total, and a split that does not is refused rather than stored.
 * 3. Money in is recorded, never inferred. Payments are the source of truth; an invoice closes
 *    when they equal its total, and an overpayment is refused rather than held as a credit this
 *    system does not model.
 *
 * Nothing here forms an opinion about a result. An invoice knows what was ordered and what it
 * costs; it does not know what the tests said.
 */
import type { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { nextInvoiceNumber, nextReceiptNumber } from '../invoice-number';

export const PAYMENT_METHODS = ['CASH', 'CARD', 'TRANSFER'] as const;
export type PaymentMethod = typeof PAYMENT_METHODS[number];

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: 'نقدي',
  CARD: 'بطاقة',
  TRANSFER: 'تحويل',
};

export interface ShareInput {
  patientShareMinor: number;
  payerShareMinor: number;
  payerId?: string | null;
  payerName?: string | null;
}

/** A bill whose shares do not add up is a bill nobody can close. */
export function sharesAddUp(totalMinor: number, patientShareMinor: number, payerShareMinor: number): boolean {
  return patientShareMinor >= 0
    && payerShareMinor >= 0
    && patientShareMinor + payerShareMinor === totalMinor;
}

/**
 * Open the invoice for an order, inside the order's own transaction.
 *
 * Called with the transaction client so the two documents cannot exist apart: an order without a
 * bill is a patient who walked out unpaid with nothing to chase, and a bill without an order is a
 * charge for something the lab never did.
 */
export async function invoiceForOrder(
  tx: Prisma.TransactionClient,
  input: { clinicId: string; orderId: string; patientId: string; totalMinor: number },
) {
  const number = await nextInvoiceNumber(tx, input.clinicId);
  return tx.labInvoice.create({
    data: {
      clinicId: input.clinicId,
      orderId: input.orderId,
      patientId: input.patientId,
      number,
      subtotalMinor: input.totalMinor,
      totalMinor: input.totalMinor,
      // until someone says otherwise the patient owes the whole bill
      patientShareMinor: input.totalMinor,
      payerShareMinor: 0,
      status: 'OPEN',
    },
  });
}

/** What has been paid against an invoice, and what is still owed. */
export function balanceOf(invoice: { totalMinor: number; patientShareMinor: number }, paidMinor: number) {
  const patientOwes = invoice.patientShareMinor;
  return {
    paidMinor,
    balanceMinor: Math.max(0, patientOwes - paidMinor),
    coveredMinor: invoice.totalMinor - invoice.patientShareMinor,
  };
}

/**
 * Change who pays what.
 *
 * Refused once money has come in: the receipts already issued were issued against the old split,
 * and moving the shares afterwards would make a closed bill disagree with its own receipts.
 */
export async function setShares(clinicId: string, invoiceId: string, input: ShareInput) {
  const invoice = await prisma.labInvoice.findFirst({
    where: { id: invoiceId, clinicId },
    include: { payments: { select: { amountMinor: true } } },
  });
  if (!invoice) throw new Error('الفاتورة غير موجودة');
  if (invoice.status === 'VOID') throw new Error('الفاتورة ملغية');
  if (invoice.payments.length) throw new Error('لا يمكن تغيير التوزيع بعد تحصيل مبلغ من الفاتورة');

  const patientShareMinor = Math.round(Number(input.patientShareMinor));
  const payerShareMinor = Math.round(Number(input.payerShareMinor));
  if (!Number.isFinite(patientShareMinor) || !Number.isFinite(payerShareMinor)) {
    throw new Error('المبالغ غير صحيحة');
  }
  if (!sharesAddUp(invoice.totalMinor, patientShareMinor, payerShareMinor)) {
    throw new Error('نصيب المريض والجهة لازم يساووا إجمالي الفاتورة');
  }

  return prisma.labInvoice.update({
    where: { id: invoiceId },
    data: {
      patientShareMinor,
      payerShareMinor,
      payerId: payerShareMinor > 0 ? input.payerId ?? null : null,
      payerName: payerShareMinor > 0 ? input.payerName ?? null : null,
    },
  });
}

/**
 * Put a discount on a bill, with the reason and the person.
 *
 * Refused once money has been taken: the receipts were issued against the old total, and a bill
 * that shrinks after a receipt exists no longer matches what the patient holds. The split is
 * re-derived from the discounted total — a payer covering 2000 of a 6000 bill covers the same
 * share of a 4500 one, and the patient's share is the remainder, so the two still add up.
 */
export async function applyDiscount(clinicId: string, invoiceId: string, input: {
  amountMinor: number;
  reason?: string | null;
  byId?: string | null;
  byName?: string | null;
}) {
  const amountMinor = Math.round(Number(input.amountMinor));
  if (!Number.isFinite(amountMinor) || amountMinor < 0) throw new Error('الخصم غير صحيح');

  return prisma.$transaction(async tx => {
    const invoice = await tx.labInvoice.findFirst({
      where: { id: invoiceId, clinicId },
      include: { payments: { select: { id: true } } },
    });
    if (!invoice) throw new Error('الفاتورة غير موجودة');
    if (invoice.status === 'VOID') throw new Error('الفاتورة ملغية');
    if (invoice.payments.length) throw new Error('لا يمكن إضافة خصم بعد تحصيل مبلغ من الفاتورة');
    // a bill written before the quote was stored has no subtotal; its total is the quote
    const subtotal = invoice.subtotalMinor > 0 ? invoice.subtotalMinor : invoice.totalMinor;
    if (amountMinor > subtotal) throw new Error('الخصم أكبر من إجمالي الفاتورة');
    if (amountMinor > 0 && !String(input.reason ?? '').trim()) throw new Error('لازم سبب للخصم');

    const totalMinor = subtotal - amountMinor;
    // the payer keeps its share of the bill; the patient takes the difference
    const payerShareMinor = invoice.payerShareMinor > 0 && subtotal > 0
      ? Math.min(totalMinor, Math.round((invoice.payerShareMinor / subtotal) * totalMinor))
      : 0;
    const patientShareMinor = totalMinor - payerShareMinor;

    return tx.labInvoice.update({
      where: { id: invoice.id },
      data: {
        discountMinor: amountMinor,
        discountReason: amountMinor > 0 ? String(input.reason).trim() : null,
        discountById: amountMinor > 0 ? input.byId ?? null : null,
        discountByName: amountMinor > 0 ? input.byName ?? null : null,
        totalMinor,
        patientShareMinor,
        payerShareMinor,
      },
    });
  });
}

export interface PaymentInput {
  amountMinor: number;
  method?: PaymentMethod | string;
  receivedById?: string | null;
  receivedByName?: string | null;
  note?: string | null;
  at?: Date;
}

/**
 * Take a payment and issue its receipt.
 *
 * The check and the insert are one transaction: two desks collecting the last instalment at the
 * same moment must not both be told there is a balance left.
 */
export async function recordPayment(clinicId: string, invoiceId: string, input: PaymentInput) {
  const amountMinor = Math.round(Number(input.amountMinor));
  if (!Number.isFinite(amountMinor) || amountMinor <= 0) throw new Error('المبلغ لازم يكون أكبر من صفر');
  const method = (input.method ?? 'CASH') as string;
  if (!PAYMENT_METHODS.includes(method as PaymentMethod)) throw new Error('طريقة الدفع غير معروفة');

  return prisma.$transaction(async tx => {
    const invoice = await tx.labInvoice.findFirst({
      where: { id: invoiceId, clinicId },
      include: { payments: { select: { amountMinor: true } } },
    });
    if (!invoice) throw new Error('الفاتورة غير موجودة');
    if (invoice.status === 'VOID') throw new Error('الفاتورة ملغية');

    const paid = invoice.payments.reduce((sum, p) => sum + p.amountMinor, 0);
    // the patient's share is what the desk collects; the payer's part is not cash at this window
    const owed = invoice.patientShareMinor;
    if (paid + amountMinor > owed) {
      throw new Error('المبلغ أكبر من الباقي على الفاتورة');
    }

    const receiptNo = await nextReceiptNumber(tx, clinicId);
    const payment = await tx.labPayment.create({
      data: {
        clinicId,
        invoiceId,
        patientId: invoice.patientId,
        receiptNo,
        amountMinor,
        method,
        receivedAt: input.at ?? new Date(),
        receivedById: input.receivedById ?? null,
        receivedByName: input.receivedByName ?? null,
        note: input.note ?? null,
      },
    });

    const nowPaid = paid + amountMinor;
    if (nowPaid === owed) {
      await tx.labInvoice.update({ where: { id: invoice.id }, data: { status: 'PAID', settledAt: new Date() } });
    }
    return { payment, paidMinor: nowPaid, balanceMinor: owed - nowPaid };
  });
}

/** Void an invoice nobody has paid. Once money is in, it needs a refund, not a void. */
export async function voidInvoice(clinicId: string, invoiceId: string, reason: string) {
  const invoice = await prisma.labInvoice.findFirst({
    where: { id: invoiceId, clinicId },
    include: { payments: { select: { id: true } } },
  });
  if (!invoice) throw new Error('الفاتورة غير موجودة');
  if (invoice.status === 'VOID') return invoice;
  if (invoice.payments.length) throw new Error('لا يمكن إلغاء فاتورة حُصّل منها — يجب استرداد');
  return prisma.labInvoice.update({
    where: { id: invoiceId },
    data: { status: 'VOID', voidedAt: new Date(), voidReason: reason || null },
  });
}

/** The bill a receptionist works from: what is still owed, newest first. */
export async function openInvoices(clinicId: string, options: { q?: string; take?: number } = {}) {
  const take = Math.min(200, Math.max(1, options.take ?? 50));
  const invoices = await prisma.labInvoice.findMany({
    where: {
      clinicId,
      status: 'OPEN',
      ...(options.q
        ? {
            OR: [
              { number: { contains: options.q, mode: 'insensitive' } },
              { patient: { name: { contains: options.q, mode: 'insensitive' } } },
              { order: { reportNo: Number(options.q) || -1 } },
            ],
          }
        : {}),
    },
    // newest first, and by number when two were issued in the same minute: a receptionist
    // looking for the bill she just made needs it at the top, every time
    orderBy: [{ issuedAt: 'desc' }, { number: 'desc' }],
    take,
    include: {
      patient: { select: { id: true, name: true, phone: true } },
      order: { select: { id: true, reportNo: true, priority: true, orderedAt: true, lines: { select: { id: true } } } },
      payments: { select: { amountMinor: true } },
    },
  });
  return invoices.map(inv => {
    const paid = inv.payments.reduce((sum, p) => sum + p.amountMinor, 0);
    return {
      id: inv.id,
      number: inv.number,
      patient: inv.patient,
      order: { id: inv.order.id, reportNo: inv.order.reportNo, priority: inv.order.priority, orderedAt: inv.order.orderedAt, tests: inv.order.lines.length },
      totalMinor: inv.totalMinor,
      patientShareMinor: inv.patientShareMinor,
      payerShareMinor: inv.payerShareMinor,
      payerName: inv.payerName,
      issuedAt: inv.issuedAt,
      ...balanceOf(inv, paid),
    };
  });
}

/** One invoice with its order's lines and its receipts, for the detail drawer and the printout. */
export async function invoiceDetail(clinicId: string, invoiceId: string) {
  const inv = await prisma.labInvoice.findFirst({
    where: { id: invoiceId, clinicId },
    include: {
      patient: { select: { id: true, name: true, phone: true } },
      order: {
        include: {
          lines: { select: { id: true, priceMinor: true, nameArSnapshot: true, nameEnSnapshot: true, unitSnapshot: true } },
        },
      },
      payments: { orderBy: [{ receivedAt: 'asc' }, { id: 'asc' }] },
    },
  });
  if (!inv) return null;
  const paid = inv.payments.reduce((sum, p) => sum + p.amountMinor, 0);
  return {
    id: inv.id,
    number: inv.number,
    status: inv.status,
    issuedAt: inv.issuedAt,
    settledAt: inv.settledAt,
    voidedAt: inv.voidedAt,
    patient: inv.patient,
    order: {
      id: inv.order.id,
      reportNo: inv.order.reportNo,
      orderedAt: inv.order.orderedAt,
      homeCollection: inv.order.homeCollection,
      homeFeeMinor: inv.order.homeFeeMinor,
      totalMinor: inv.order.totalMinor,
      lines: inv.order.lines,
    },
    subtotalMinor: inv.subtotalMinor,
    taxMinor: inv.taxMinor,
    discountMinor: inv.discountMinor,
    discountReason: inv.discountReason,
    discountByName: inv.discountByName,
    totalMinor: inv.totalMinor,
    patientShareMinor: inv.patientShareMinor,
    payerShareMinor: inv.payerShareMinor,
    payerName: inv.payerName,
    payments: inv.payments.map(p => ({
      id: p.id,
      receiptNo: p.receiptNo,
      amountMinor: p.amountMinor,
      method: p.method,
      methodLabel: METHOD_LABEL[p.method as PaymentMethod] ?? p.method,
      receivedAt: p.receivedAt,
      receivedByName: p.receivedByName,
    })),
    ...balanceOf(inv, paid),
  };
}

/**
 * The shift close-out: what came in, by method, and what is still owed.
 *
 * A receptionist hands over cash at the end of a shift and needs the number the drawer must hold.
 * This counts payments recorded in the window, not invoices issued in it, because a bill raised at
 * four and paid at six belongs to the shift that took the money.
 */
export async function shiftTotals(clinicId: string, from: Date, to: Date) {
  const payments = await prisma.labPayment.findMany({
    where: { clinicId, receivedAt: { gte: from, lt: to } },
    select: { amountMinor: true, method: true, receiptNo: true, invoiceId: true },
  });
  const byMethod = PAYMENT_METHODS.map(method => {
    const rows = payments.filter(p => p.method === method);
    return {
      method,
      label: METHOD_LABEL[method],
      count: rows.length,
      totalMinor: rows.reduce((sum, p) => sum + p.amountMinor, 0),
    };
  });
  const open = await prisma.labInvoice.findMany({
    where: { clinicId, status: 'OPEN' },
    select: { patientShareMinor: true, payments: { select: { amountMinor: true } } },
  });
  const outstandingMinor = open.reduce((sum, inv) => {
    const paid = inv.payments.reduce((s, p) => s + p.amountMinor, 0);
    return sum + Math.max(0, inv.patientShareMinor - paid);
  }, 0);
  return {
    from,
    to,
    byMethod,
    totalMinor: byMethod.reduce((sum, m) => sum + m.totalMinor, 0),
    receipts: payments.length,
    outstandingMinor,
    openInvoices: open.length,
  };
}

/**
 * One receipt: what was paid, on which bill, and what is left.
 *
 * It carries no test names and no values. A receipt is a money document that leaves the lab in a
 * patient's pocket, and what a patient had tested is not the business of anyone who finds it.
 */
export async function receiptFor(clinicId: string, paymentId: string) {
  const payment = await prisma.labPayment.findFirst({
    where: { id: paymentId, clinicId },
    include: {
      patient: { select: { id: true, name: true, phone: true } },
      invoice: {
        include: {
          payments: { select: { amountMinor: true } },
          order: { select: { reportNo: true, orderedAt: true, lines: { select: { id: true } } } },
        },
      },
    },
  });
  if (!payment) return null;

  const paidOnInvoice = payment.invoice.payments.reduce((sum, p) => sum + p.amountMinor, 0);
  return {
    id: payment.id,
    receiptNo: payment.receiptNo,
    amountMinor: payment.amountMinor,
    method: payment.method,
    methodLabel: METHOD_LABEL[payment.method as PaymentMethod] ?? payment.method,
    receivedAt: payment.receivedAt,
    receivedByName: payment.receivedByName,
    note: payment.note,
    patient: payment.patient,
    invoice: {
      id: payment.invoice.id,
      number: payment.invoice.number,
      status: payment.invoice.status,
      subtotalMinor: payment.invoice.subtotalMinor,
      taxMinor: payment.invoice.taxMinor,
      discountMinor: payment.invoice.discountMinor,
      totalMinor: payment.invoice.totalMinor,
      patientShareMinor: payment.invoice.patientShareMinor,
      reportNo: payment.invoice.order.reportNo,
      items: payment.invoice.order.lines.length,
    },
    paidOnInvoice,
    balanceMinor: Math.max(0, payment.invoice.patientShareMinor - paidOnInvoice),
  };
}
