/**
 * Text on a PDF page.
 *
 * A PDF canvas draws the glyphs a string names, in the order given, with no
 * shaping and no bidi. `shapeForPdf` produces the shaped, visually ordered
 * string; this module measures it and puts it on the page. Every glyph is drawn
 * at its own x so the result does not depend on the viewer's text engine.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { rgb, type PDFDocument, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { shapeForPdf } from '../arabic-text';

const FONT_PATH = join(process.cwd(), 'assets', 'fonts', 'Amiri-Regular.ttf');
let cachedFont: Buffer | null = null;

/**
 * Amiri carries Latin and Arabic in one face with real init/medi/fina features.
 * `subset: false` is required: the shaper emits Arabic presentation forms and a
 * subset would drop the ones it did not see at embed time.
 */
export async function embedDocumentFont(doc: PDFDocument): Promise<PDFFont> {
  if (!cachedFont) cachedFont = await readFile(FONT_PATH);
  doc.registerFontkit(fontkit);
  return doc.embedFont(cachedFont, { subset: false });
}

// Printed ink is the screen's ink, so a prescription and the screen that made it
// are not two different greys. A PDF cannot read a CSS variable, so these are the
// token values written out once, here, and nowhere else in the PDF layer:
//   INK   = --ink   #111827      MUTED = --soft #6b7280      RULE = --line #e5e7eb
// A receipt stays ink on white: it is paper, not a screen, so no fills and no
// accent — the only colour on a printed document is black.
export const INK = rgb(17 / 255, 24 / 255, 39 / 255);
export const MUTED = rgb(107 / 255, 114 / 255, 128 / 255);
export const RULE = rgb(229 / 255, 231 / 255, 235 / 255);

export interface LineOptions {
  /** x of the alignment edge: the right edge for `right`, the left edge for `left`. */
  x: number;
  y: number;
  size: number;
  align?: 'right' | 'left';
  color?: RGB;
}

export function measureLine(font: PDFFont, text: string, size: number): number {
  return font.widthOfTextAtSize(shapeForPdf(text), size);
}

/** Draw one line; returns the width it took. */
export function drawLine(page: PDFPage, font: PDFFont, text: string, opts: LineOptions): number {
  const visual = shapeForPdf(text);
  const color = opts.color ?? INK;
  const width = font.widthOfTextAtSize(visual, opts.size);
  let x = opts.align === 'left' ? opts.x : opts.x - width;
  for (const char of visual) {
    if (char !== ' ') page.drawText(char, { x, y: opts.y, size: opts.size, font, color });
    x += font.widthOfTextAtSize(char, opts.size);
  }
  return width;
}

/** Break a logical line into lines that fit `maxWidth`, on spaces. */
export function wrapText(font: PDFFont, text: string, size: number, maxWidth: number): string[] {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && measureLine(font, candidate, size) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export interface ParagraphOptions {
  x: number;
  y: number;
  size: number;
  maxWidth: number;
  align?: 'right' | 'left';
  color?: RGB;
  lineHeight?: number;
}

/** Draw wrapped text; returns the y below the last line. */
export function drawParagraph(page: PDFPage, font: PDFFont, text: string, opts: ParagraphOptions): number {
  const lineHeight = opts.lineHeight ?? opts.size * 1.75;
  let y = opts.y;
  for (const line of wrapText(font, text, opts.size, opts.maxWidth)) {
    drawLine(page, font, line, { x: opts.x, y, size: opts.size, align: opts.align, color: opts.color });
    y -= lineHeight;
  }
  return y;
}

/** A horizontal rule. */
export function rule(page: PDFPage, y: number, fromX: number, toX: number, thickness = 0.8, color = RULE) {
  page.drawLine({ start: { x: fromX, y }, end: { x: toX, y }, thickness, color });
}

/** Thousands separators and two decimals, without depending on ICU data. */
export function money(value: number): string {
  const fixed = (Math.round(Number(value ?? 0) * 100) / 100).toFixed(2);
  const [whole, fraction] = fixed.split('.');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction}`;
}

/** dd/mm/yyyy in the clinic's zone. */
export function formatDate(date: Date | string, timeZone: string, withTime = false): string {
  const value = date instanceof Date ? date : new Date(date);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, day: '2-digit', month: '2-digit', year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
  }).formatToParts(value);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '';
  const day = `${get('day')}/${get('month')}/${get('year')}`;
  return withTime ? `${day} ${get('hour')}:${get('minute')}` : day;
}

/** Age in whole years, from a date of birth. */
export function ageFrom(birthDate: Date | string | null | undefined, now: Date = new Date()): number | null {
  if (!birthDate) return null;
  const born = birthDate instanceof Date ? birthDate : new Date(birthDate);
  if (Number.isNaN(born.getTime())) return null;
  let age = now.getFullYear() - born.getFullYear();
  const beforeBirthday =
    now.getMonth() < born.getMonth() || (now.getMonth() === born.getMonth() && now.getDate() < born.getDate());
  if (beforeBirthday) age -= 1;
  return age >= 0 ? age : null;
}

/** Shorten a string until it fits, with an ellipsis, so a cell never spills. */
export function fitLine(font: PDFFont, text: string, size: number, maxWidth: number): string {
  const value = String(text ?? '');
  if (measureLine(font, value, size) <= maxWidth) return value;
  const chars = [...value];
  let cut = chars.length;
  while (cut > 1 && measureLine(font, `${chars.slice(0, cut).join('')}…`, size) > maxWidth) cut -= 1;
  return `${chars.slice(0, cut).join('')}…`;
}

export interface Column {
  label: string;
  width: number;
}

/** One table row, columns laid out right to left; returns the row width. */
export function drawRow(
  page: PDFPage,
  font: PDFFont,
  columns: Column[],
  cells: string[],
  opts: { rightX: number; y: number; size: number; color?: RGB },
): number {
  let edge = opts.rightX;
  const padding = 6;
  columns.forEach((column, index) => {
    const text = fitLine(font, cells[index] ?? '', opts.size, column.width - padding * 2);
    drawLine(page, font, text, { x: edge - padding, y: opts.y, size: opts.size, color: opts.color });
    edge -= column.width;
  });
  return columns.reduce((sum, column) => sum + column.width, 0);
}

/**
 * An amount in piastres as "1,234.50" — the one money format the documents use.
 * Integer arithmetic only: a printed total must not depend on float rounding.
 */
export function moneyMinor(minor: number): string {
  const value = Math.round(Number(minor) || 0);
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}${whole}.${String(abs % 100).padStart(2, '0')}`;
}

/** A rate in basis points as "14%" / "2.5%". */
export function percent(bp: number): string {
  const value = Math.round(Number(bp) || 0);
  const whole = Math.trunc(value / 100);
  const fraction = Math.abs(value % 100);
  return fraction === 0 ? `${whole}%` : `${whole}.${String(fraction).padStart(2, '0').replace(/0$/, '')}%`;
}
