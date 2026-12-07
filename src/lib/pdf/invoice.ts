/**
 * The printed invoice: number, patient, one row per line item, the total, and
 * whether it is paid.
 */
import { PDFDocument } from 'pdf-lib';
import { MUTED, drawLine, drawRow, formatDate, money, rule, type Column } from './text';
import { embedDocumentFont } from './text';
import { ensureSpace, finishSheet, labelValue, startSheet, type SheetClinic } from './sheet';

export interface InvoiceItem {
  desc?: string | null;
  qty: number;
  price: number;
}

export interface InvoiceInput {
  clinic: SheetClinic & { timezone?: string | null };
  patient: { name: string; phone?: string | null; nationalId?: string | null };
  invoice: {
    number: string;
    items: InvoiceItem[];
    total: number;
    status: 'PAID' | 'UNPAID';
    issuedAt: Date | string;
    dueAt?: Date | string | null;
  };
}

const STATUS_AR: Record<string, string> = { PAID: 'مدفوعة', UNPAID: 'غير مدفوعة' };

export async function buildInvoicePdf(input: InvoiceInput): Promise<Uint8Array> {
  const { clinic, patient, invoice } = input;
  const timezone = clinic.timezone || 'Africa/Cairo';
  const doc = await PDFDocument.create();
  const font = await embedDocumentFont(doc);
  doc.setTitle(`فاتورة ${invoice.number}`);
  doc.setCreator('Noor HMS');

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

  for (const item of invoice.items ?? []) {
    ensureSpace(ctx, 40);
    drawRow(ctx.page, font, columns, [
      item.desc || '—',
      String(item.qty),
      money(item.price),
      money(Number(item.qty) * Number(item.price)),
    ], { rightX: ctx.rightX, y: ctx.y, size: 11 });
    ctx.y -= 12;
    rule(ctx.page, ctx.y + 8, ctx.leftX, ctx.rightX, 0.4);
    ctx.y -= 12;
  }

  ensureSpace(ctx, 70);
  ctx.y -= 6;
  const totalLabel = 'الإجمالي المستحق';
  const totalValue = `${money(invoice.total)} ج.م`;
  const totalValueWidth = drawLine(ctx.page, font, totalValue, {
    x: ctx.rightX, y: ctx.y, size: 14,
  });
  drawLine(ctx.page, font, totalLabel, {
    x: ctx.rightX - totalValueWidth - 12, y: ctx.y, size: 12, color: MUTED,
  });
  ctx.y -= 26;
  rule(ctx.page, ctx.y + 14, ctx.rightX - 200, ctx.rightX, 1);

  finishSheet(ctx, `Noor HMS · ${clinic.name}`);
  return doc.save();
}
