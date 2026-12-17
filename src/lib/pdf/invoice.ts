/**
 * The printed invoice: number, patient, one row per line item, the parts of the
 * total, and what has actually been paid.
 *
 * Every amount is piastres and every printed number comes from the invoice row
 * itself (computed once by invoiceTotals), so the rows, the discount, the tax
 * and the total on paper are the same numbers the database holds.
 */
import { PDFDocument } from 'pdf-lib';
import {
  MUTED, drawLine, drawRow, formatDate, moneyMinor, percent, rule, type Column,
} from './text';
import { embedDocumentFont } from './text';
import { ensureSpace, finishSheet, labelValue, startSheet, type SheetClinic } from './sheet';
import { doctorName } from '@/lib/format';
import { moneyText } from '@/lib/money';

export interface InvoiceLineInput {
  description: string;
  qty: number;
  unitMinor: number;
  lineTotalMinor: number;
}

export interface InvoiceInput {
  clinic: SheetClinic & { timezone?: string | null };
  patient: { name: string; phone?: string | null; nationalId?: string | null };
  doctor?: { name: string } | null;
  invoice: {
    number: string;
    lines: InvoiceLineInput[];
    subtotalMinor: number;
    discountMinor: number;
    taxMinor: number;
    taxBp: number;
    totalMinor: number;
    paidMinor: number;
    status: 'PAID' | 'PARTIAL' | 'UNPAID';
    issuedAt: Date | string;
    dueAt?: Date | string | null;
  };
}

const STATUS_AR: Record<string, string> = {
  PAID: 'مدفوعة',
  PARTIAL: 'مدفوعة جزئياً',
  UNPAID: 'غير مدفوعة',
};

export async function buildInvoicePdf(input: InvoiceInput): Promise<Uint8Array> {
  const { clinic, patient, invoice, doctor } = input;
  const timezone = clinic.timezone || 'Africa/Cairo';
  const doc = await PDFDocument.create();
  const font = await embedDocumentFont(doc);
  doc.setTitle(`فاتورة ${invoice.number}`);
  doc.setCreator('مدار HMS');

  const ctx = await startSheet(doc, font, clinic, 'فاتورة');
  const bodyWidth = ctx.rightX - ctx.leftX;

  labelValue(ctx, 'رقم الفاتورة: ', invoice.number, { valueSize: 12 });
  drawLine(ctx.page, font, `التاريخ: ${formatDate(invoice.issuedAt, timezone)}`, {
    x: ctx.leftX, y: ctx.y, size: 11, align: 'left',
  });
  ctx.y -= 22;

  labelValue(ctx, 'المريض: ', patient.name, { valueSize: 12 });
  drawLine(ctx.page, font, `الحالة: ${STATUS_AR[invoice.status] ?? invoice.status}`, {
    x: ctx.leftX, y: ctx.y, size: 11, align: 'left',
  });
  ctx.y -= 22;

  if (patient.phone) {
    drawLine(ctx.page, font, `الهاتف: ${patient.phone}`, { x: ctx.leftX, y: ctx.y, size: 10, align: 'left' });
    ctx.y -= 18;
  }
  if (patient.nationalId) {
    labelValue(ctx, 'الرقم القومي: ', patient.nationalId, { labelSize: 10, valueSize: 10 });
    ctx.y -= 18;
  }
  if (doctor?.name) {
    labelValue(ctx, 'الطبيب: ', doctorName(doctor.name), { labelSize: 10, valueSize: 10 });
    ctx.y -= 18;
  }
  if (invoice.dueAt) {
    labelValue(ctx, 'تاريخ الاستحقاق: ', formatDate(invoice.dueAt, timezone), { labelSize: 10, valueSize: 10 });
    ctx.y -= 20;
  }

  ctx.y -= 4;
  const columns: Column[] = [
    { label: 'البند', width: bodyWidth - 240 },
    { label: 'الكمية', width: 70 },
    { label: 'السعر', width: 85 },
    { label: 'الإجمالي', width: 85 },
  ];
  rule(ctx.page, ctx.y + 12, ctx.leftX, ctx.rightX, 0.6);
  drawRow(ctx.page, font, columns, columns.map(c => c.label), {
    rightX: ctx.rightX, y: ctx.y, size: 10, color: MUTED,
  });
  ctx.y -= 8;
  rule(ctx.page, ctx.y + 10, ctx.leftX, ctx.rightX, 0.6);
  ctx.y -= 12;

  for (const line of invoice.lines ?? []) {
    ensureSpace(ctx, 40);
    drawRow(ctx.page, font, columns, [
      line.description || '—',
      String(line.qty),
      moneyMinor(line.unitMinor),
      moneyMinor(line.lineTotalMinor),
    ], { rightX: ctx.rightX, y: ctx.y, size: 11 });
    ctx.y -= 12;
    rule(ctx.page, ctx.y + 8, ctx.leftX, ctx.rightX, 0.4);
    ctx.y -= 12;
  }

  ensureSpace(ctx, 150);
  ctx.y -= 6;

  /** One totals row: label right, value left, on the same baseline. */
  const totalRow = (label: string, value: string, size = 11, muted = true) => {
    drawLine(ctx.page, font, label, {
      x: ctx.rightX, y: ctx.y, size, color: muted ? MUTED : undefined,
    });
    drawLine(ctx.page, font, value, { x: ctx.leftX, y: ctx.y, size, align: 'left' });
    ctx.y -= size + 8;
  };

  totalRow('الإجمالي قبل الخصم', `${moneyText(invoice.subtotalMinor)}`);
  if (invoice.discountMinor > 0) {
    totalRow('الخصم', `- ${moneyText(invoice.discountMinor)}`);
  }
  if (invoice.taxMinor > 0 || invoice.taxBp > 0) {
    totalRow(`الضريبة (${percent(invoice.taxBp)})`, `${moneyText(invoice.taxMinor)}`);
  }

  ctx.y -= 4;
  rule(ctx.page, ctx.y + 18, ctx.leftX, ctx.rightX, 0.8);
  totalRow('الإجمالي المستحق', `${moneyText(invoice.totalMinor)}`, 14, false);
  ctx.y -= 6;

  if (invoice.paidMinor > 0) {
    totalRow('المدفوع', `${moneyText(invoice.paidMinor)}`);
    const remaining = Math.max(0, invoice.totalMinor - invoice.paidMinor);
    totalRow('المتبقي', `${moneyText(remaining)}`, 12, false);
  }

  finishSheet(ctx, `مدار HMS · ${clinic.name}`);
  return doc.save();
}
