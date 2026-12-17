/**
 * The printed credit note: the same sheet as the invoice, reversing it.
 *
 * A note and the invoice it reverses have to read as one accounting record, so this uses the
 * same header, the same embedded font and the same money formatting, and it carries the
 * clinic's identity exactly as the invoice prints it. What differs is the content: the
 * invoice it reverses, the reason, who issued it, and the note's own tax figures.
 */
import { PDFDocument } from 'pdf-lib';
import {
  MUTED, drawLine, formatDate, moneyMinor, percent,
} from './text';
import { embedDocumentFont } from './text';
import { finishSheet, labelValue, startSheet, type SheetClinic } from './sheet';
import { CREDIT_NOTE_REASON_LABEL, type CreditNoteReasonValue } from '@/lib/credit-notes';
import { moneyText } from '@/lib/money';

export interface CreditNoteInput {
  clinic: SheetClinic & { timezone?: string | null };
  patient: { name: string; phone?: string | null };
  invoiceNumber: string;
  issuedByName?: string | null;
  note: {
    number: string;
    reason: CreditNoteReasonValue;
    reasonNote?: string | null;
    amountMinor: number;
    subtotalMinor: number;
    taxMinor: number;
    taxBp: number;
    totalMinor: number;
    issuedAt: Date | string;
  };
}

export async function buildCreditNotePdf(input: CreditNoteInput): Promise<Uint8Array> {
  const { clinic, patient, note, invoiceNumber } = input;
  const timezone = clinic.timezone || 'Africa/Cairo';
  const doc = await PDFDocument.create();
  const font = await embedDocumentFont(doc);
  doc.setTitle(`إشعار دائن ${note.number}`);
  doc.setCreator('مدار HMS');

  const ctx = await startSheet(doc, font, clinic, 'إشعار دائن');

  labelValue(ctx, 'رقم الإشعار: ', note.number, { valueSize: 12 });
  drawLine(ctx.page, font, `التاريخ: ${formatDate(note.issuedAt, timezone)}`, {
    x: ctx.leftX, y: ctx.y, size: 11, align: 'left',
  });
  ctx.y -= 22;

  labelValue(ctx, 'المريض: ', patient.name, { valueSize: 12 });
  ctx.y -= 22;

  labelValue(ctx, 'الفاتورة المرتجعة: ', invoiceNumber, { labelSize: 10, valueSize: 10 });
  ctx.y -= 18;

  const reason = CREDIT_NOTE_REASON_LABEL[note.reason] ?? note.reason;
  labelValue(ctx, 'السبب: ', note.reasonNote ? `${reason} — ${note.reasonNote}` : reason, { labelSize: 10, valueSize: 10 });
  ctx.y -= 18;

  if (input.issuedByName) {
    labelValue(ctx, 'صدر بواسطة: ', input.issuedByName, { labelSize: 10, valueSize: 10 });
    ctx.y -= 18;
  }

  ctx.y -= 10;

  /** One totals row: label right, value left, on the same baseline — the invoice's own shape. */
  const totalRow = (label: string, value: string, size = 11, muted = true) => {
    drawLine(ctx.page, font, label, { x: ctx.rightX, y: ctx.y, size, color: muted ? MUTED : undefined });
    drawLine(ctx.page, font, value, { x: ctx.leftX, y: ctx.y, size, align: 'left' });
    ctx.y -= size + 8;
  };

  totalRow('الإجمالي قبل الضريبة', `${moneyText(note.subtotalMinor)}`);
  if (note.taxMinor > 0 || note.taxBp > 0) {
    totalRow(`الضريبة (${percent(note.taxBp)})`, `${moneyText(note.taxMinor)}`);
  }
  ctx.y -= 4;
  totalRow('إجمالي الإشعار', `${moneyText(note.totalMinor)}`, 14, false);

  ctx.y -= 10;
  drawLine(ctx.page, font, 'الإشعار بيرد المبلغ على الورق: الفاتورة والدفعة بيفضلوا في السجل.', {
    x: ctx.leftX, y: ctx.y, size: 9, color: MUTED, align: 'left',
  });

  finishSheet(ctx, `مدار HMS · ${clinic.name}`);
  return doc.save();
}
