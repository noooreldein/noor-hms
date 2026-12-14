/**
 * The shared frame of a printed clinic document: who the clinic is at the top,
 * who generated the sheet at the bottom, and one place that decides the margins
 * so both documents line up.
 */
import { PDFDocument, type PDFFont, type PDFPage } from 'pdf-lib';
import { MUTED, drawLine, measureLine, rule } from './text';

export const A4: [number, number] = [595.28, 841.89];
export const MARGIN = 46;

export interface SheetClinic {
  name: string;
  specialty?: string | null;
  phone?: string | null;
  address?: string | null;
  /// Printed under the identity line when the clinic has one. Never a reason to refuse a
  /// document: a clinic that has not filled it in still issues invoices.
  taxRegistrationNumber?: string | null;
}

export interface SheetContext {
  doc: PDFDocument;
  font: PDFFont;
  page: PDFPage;
  y: number;
  clinic: SheetClinic;
  title: string;
  /** right edge for right-aligned text, left edge for left-aligned */
  rightX: number;
  leftX: number;
  bottomY: number;
}

export async function startSheet(
  doc: PDFDocument,
  font: PDFFont,
  clinic: SheetClinic,
  title: string,
): Promise<SheetContext> {
  const page = doc.addPage(A4);
  const [width, height] = A4;
  const rightX = width - MARGIN;
  const leftX = MARGIN;

  drawLine(page, font, clinic.name, { x: rightX, y: height - 66, size: 19 });
  let y = height - 84;
  const subtitle = [clinic.specialty, clinic.phone, clinic.address].filter(Boolean).join('  ·  ');
  if (subtitle) {
    drawLine(page, font, subtitle, { x: rightX, y, size: 10, color: MUTED });
    y -= 16;
  }
  if (clinic.taxRegistrationNumber) {
    drawLine(page, font, `الرقم الضريبي: ${clinic.taxRegistrationNumber}`, { x: rightX, y, size: 10, color: MUTED });
    y -= 16;
  }
  rule(page, y - 6, leftX, rightX);
  y -= 34;

  drawLine(page, font, title, { x: rightX, y, size: 15 });
  y -= 26;

  return { doc, font, page, y, clinic, title, rightX, leftX, bottomY: 64 };
}

/** Add a page when the next block would run past the bottom margin. */
export function ensureSpace(ctx: SheetContext, needed: number): void {
  if (ctx.y - needed >= ctx.bottomY) return;
  const page = ctx.doc.addPage(A4);
  const [width, height] = A4;
  ctx.page = page;
  ctx.y = height - 70;
  drawLine(page, ctx.font, ctx.clinic.name, { x: ctx.rightX, y: ctx.y, size: 11, color: MUTED });
  ctx.y -= 12;
  drawLine(page, ctx.font, `${ctx.title} (تكملة)`, { x: ctx.rightX, y: ctx.y, size: 9, color: MUTED });
  ctx.y -= 18;
  rule(page, ctx.y + 6, ctx.leftX, ctx.rightX);
}

/** Footer on every page: what generated it, and when. */
export function finishSheet(ctx: SheetContext, note: string): void {
  const pages = ctx.doc.getPages();
  pages.forEach((page, index) => {
    const [width] = A4;
    rule(page, 46, MARGIN, width - MARGIN, 0.6);
    drawLine(page, ctx.font, note, { x: width - MARGIN, y: 34, size: 8, color: MUTED });
    drawLine(page, ctx.font, `${index + 1} / ${pages.length}`, {
      x: MARGIN, y: 34, size: 8, color: MUTED, align: 'left',
    });
  });
}

/** Two-column label/value row, right aligned. */
export function labelValue(
  ctx: SheetContext,
  label: string,
  value: string,
  opts: { valueSize?: number; labelSize?: number } = {},
): void {
  const labelSize = opts.labelSize ?? 10;
  const valueSize = opts.valueSize ?? 12;
  const labelWidth = measureLine(ctx.font, label, labelSize) + 8;
  drawLine(ctx.page, ctx.font, label, { x: ctx.rightX, y: ctx.y, size: labelSize, color: MUTED });
  drawLine(ctx.page, ctx.font, value, { x: ctx.rightX - labelWidth, y: ctx.y, size: valueSize });
}
