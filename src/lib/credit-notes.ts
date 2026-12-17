import type { Prisma } from '@prisma/client';
import { prisma } from './db';
import { NOT_DELETED } from './soft-delete';
import { nextCreditNoteNumber } from './credit-note-number';
import { coveredMinor } from './invoice-status';

/**
 * A credit note reverses part or all of an invoice.
 *
 * Three conditions, all checked here rather than in the panel, because a note that can be
 * raised freely is a way to make revenue disappear:
 *  1. the invoice bills a visit that was cancelled — a note is not a discount;
 *  2. money was actually received on it — a note reverses money, it does not invent it;
 *  3. the amount is within what was received and not already credited.
 *
 * The note keeps its own tax figures, taken from the invoice's rate at the moment of issue,
 * so correcting the invoice later cannot rewrite a document that has already been filed.
 */
export type CreditNoteReasonValue = 'CANCELLED_VISIT' | 'WRONG_AMOUNT' | 'DUPLICATE' | 'OTHER';

export const CREDIT_NOTE_REASON_LABEL: Record<CreditNoteReasonValue, string> = {
  CANCELLED_VISIT: 'زيارة اتلغت',
  WRONG_AMOUNT: 'مبلغ غلط',
  DUPLICATE: 'فاتورة مكررة',
  OTHER: 'سبب آخر',
};

export class CreditNoteError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface IssueCreditNoteInput {
  clinicId: string;
  userId?: string | null;
  invoiceId: string;
  amountMinor: number;
  reason: CreditNoteReasonValue;
  reasonNote?: string | null;
}

export async function issueCreditNote(input: IssueCreditNoteInput) {
  const { clinicId, userId, invoiceId } = input;

  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, clinicId, ...NOT_DELETED },
    select: {
      id: true, patientId: true, payerId: true, number: true, totalMinor: true,
      paidMinor: true, payerPaidMinor: true, creditedMinor: true, taxBp: true,
      visitCancelledAt: true, resolutionKind: true,
    },
  });
  if (!invoice) throw new CreditNoteError('الفاتورة غير موجودة', 404);

  if (!invoice.visitCancelledAt) {
    throw new CreditNoteError('هذه الفاتورة لزيارة حصلت — لا يُصدر الإشعار الدائن إلا على زيارة أُلغيت', 409);
  }
  const received = coveredMinor(invoice);
  if (received <= 0) {
    throw new CreditNoteError('لم يُحصَّل مبلغ على الفاتورة — لا يوجد ما يُرد', 409);
  }

  const amountMinor = Math.trunc(Number(input.amountMinor));
  if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
    throw new CreditNoteError('مبلغ الإشعار لازم يكون أكبر من صفر');
  }
  const available = Math.max(0, received - (invoice.creditedMinor ?? 0));
  if (amountMinor > available) {
    throw new CreditNoteError(`المبلغ أكبر من المحصَّل الذي لم يُرد بعد (${(available / 100).toFixed(2)})`, 409);
  }

  const reason = input.reason;
  if (!(reason in CREDIT_NOTE_REASON_LABEL)) throw new CreditNoteError('اختر سبب الإشعار');
  const reasonNote = input.reasonNote ? String(input.reasonNote).trim().slice(0, 500) : null;
  if (reason === 'OTHER' && !reasonNote) {
    throw new CreditNoteError('اكتب سبب الإشعار — «سبب آخر» وحده لا يكفي للمراجعة');
  }

  // the note's own figures: the invoice's tax rate applied to the amount being reversed
  const taxBp = invoice.taxBp ?? 0;
  const subtotalMinor = taxBp > 0 ? Math.round((amountMinor * 10000) / (10000 + taxBp)) : amountMinor;
  const taxMinor = amountMinor - subtotalMinor;

  const note = await prisma.$transaction(async tx => {
    const number = await nextCreditNoteNumber(tx, clinicId);
    const created = await tx.creditNote.create({
      data: {
        clinicId, invoiceId: invoice.id, patientId: invoice.patientId, payerId: invoice.payerId,
        number, reason, reasonNote, amountMinor,
        subtotalMinor, taxMinor, taxBp, totalMinor: amountMinor,
        issuedById: userId ?? null,
      },
    });
    const credited = (invoice.creditedMinor ?? 0) + amountMinor;
    await tx.invoice.update({
      where: { id: invoice.id },
      data: {
        creditedMinor: { increment: amountMinor },
        // a note issued against a cancelled visit is the resolution: nothing more is owed a
        // decision, and the invoice stops counting as money to chase
        ...(credited >= received
          ? { resolutionKind: 'CREDIT_NOTE' as const, resolvedAt: new Date(), resolvedById: userId ?? null }
          : {}),
      },
    });
    return created;
  });

  return { note, invoice, received, available: available - amountMinor };
}

export type { Prisma };
