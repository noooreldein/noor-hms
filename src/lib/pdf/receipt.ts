/**
 * The printed receipt for one payment.
 *
 * A receipt is per payment, not per invoice: a patient who pays half today and
 * half next week gets two pieces of paper, and the second one shows what is
 * still owed after it. Cash change is printed only when the desk recorded it.
 */
import { PDFDocument } from 'pdf-lib';
import { MUTED, drawLine, formatDate, moneyMinor, rule } from './text';
import { embedDocumentFont } from './text';
import { finishSheet, labelValue, startSheet, type SheetClinic } from './sheet';
import { METHOD_LABELS } from '../reports';
import type { PaymentMethod } from '@prisma/client';
import { moneyText } from '@/lib/money';

export interface ReceiptInput {
  clinic: SheetClinic & { timezone?: string | null };
  patient: { name: string; phone?: string | null };
  invoice: { number: string; totalMinor: number };
  payment: {
    receiptNumber: string;
    amountMinor: number;
    method: PaymentMethod;
    tenderedMinor?: number | null;
    changeMinor?: number | null;
    reference?: string | null;
    note?: string | null;
    receivedAt: Date | string;
    /** Set when the payment was cancelled: the paper must say so. */
    voidedAt?: Date | string | null;
  };
  /** Invoice balance after this payment. */
  remainingMinor: number;
}

export async function buildReceiptPdf(input: ReceiptInput): Promise<Uint8Array> {
  const { clinic, patient, invoice, payment } = input;
  const timezone = clinic.timezone || 'Africa/Cairo';
  const doc = await PDFDocument.create();
  const font = await embedDocumentFont(doc);
  doc.setTitle(`إيصال ${payment.receiptNumber}`);
  doc.setCreator('مدار HMS');

  const ctx = await startSheet(doc, font, clinic, 'إيصال استلام');
  const bodyWidth = ctx.rightX - ctx.leftX;

  // labelValue draws both halves on the current line and leaves ctx.y alone, so
  // every row below advances y itself. One row per fact: a date and time in one
  // string reorders inside Arabic and reads as a different time on paper.
  labelValue(ctx, 'رقم الإيصال: ', payment.receiptNumber, { valueSize: 12 });
  ctx.y -= 20;
  labelValue(ctx, 'التاريخ: ', formatDate(payment.receivedAt, timezone), { labelSize: 10, valueSize: 11 });
  ctx.y -= 17;
  labelValue(ctx, 'الوقت: ', formatDate(payment.receivedAt, timezone, true).split(' ').pop() ?? '', {
    labelSize: 10, valueSize: 11,
  });
  ctx.y -= 24;

  labelValue(ctx, 'المريض: ', patient.name, { valueSize: 12 });
  drawLine(ctx.page, font, `فاتورة: ${invoice.number}`, { x: ctx.leftX, y: ctx.y, size: 11, align: 'left' });
  ctx.y -= 22;

  if (patient.phone) {
    drawLine(ctx.page, font, `الهاتف: ${patient.phone}`, { x: ctx.leftX, y: ctx.y, size: 10, align: 'left' });
    ctx.y -= 18;
  }

  // The amount, boxed and unmissable: this is the line the patient checks.
  ctx.y -= 10;
  const boxTop = ctx.y + 22;
  const boxHeight = 52;
  rule(ctx.page, boxTop, ctx.leftX, ctx.rightX, 0.8);
  rule(ctx.page, boxTop - boxHeight, ctx.leftX, ctx.rightX, 0.8);
  const amountText = `${moneyText(payment.amountMinor)}`;
  drawLine(ctx.page, font, 'المبلغ المدفوع', { x: ctx.rightX, y: boxTop - 22, size: 12, color: MUTED });
  drawLine(ctx.page, font, amountText, { x: ctx.leftX, y: boxTop - 24, size: 20, align: 'left' });
  ctx.y = boxTop - boxHeight - 22;

  const row = (label: string, value: string, size = 11, muted = true) => {
    drawLine(ctx.page, font, label, { x: ctx.rightX, y: ctx.y, size, color: muted ? MUTED : undefined });
    drawLine(ctx.page, font, value, { x: ctx.leftX, y: ctx.y, size, align: 'left' });
    ctx.y -= size + 8;
  };

  row('طريقة الدفع', METHOD_LABELS[payment.method] ?? payment.method);
  if (payment.tenderedMinor != null) {
    row('المستلم من المريض', `${moneyText(payment.tenderedMinor)}`);
  }
  if (payment.changeMinor != null && payment.changeMinor > 0) {
    row('الباقي المُعاد', `${moneyText(payment.changeMinor)}`);
  }
  if (payment.reference) row('المرجع', payment.reference);
  if (payment.note) row('ملاحظة', payment.note);

  ctx.y -= 6;
  rule(ctx.page, ctx.y + 14, ctx.leftX, ctx.rightX, 0.6);
  row('إجمالي الفاتورة', `${moneyText(invoice.totalMinor)}`);
  row('المتبقي على الفاتورة', `${moneyText(input.remainingMinor)}`, 12, false);

  if (input.remainingMinor > 0) {
    drawLine(ctx.page, font, 'الفاتورة لم تُسدد بالكامل بعد — هذا الإيصال يخص الدفعة أعلاه فقط.', {
      x: ctx.rightX, y: ctx.y, size: 9, color: MUTED,
    });
    ctx.y -= 14;
  }

  if (payment.voidedAt) {
    ctx.y -= 10;
    drawLine(ctx.page, font, 'ملغي — هذا الإيصال لا يُحتسب، والمبلغ لا يظهر في أي حساب.', {
      x: ctx.rightX, y: ctx.y, size: 12,
    });
    ctx.y -= 16;
  }

  void bodyWidth;
  finishSheet(ctx, `مدار HMS · ${clinic.name}`);
  return doc.save();
}
