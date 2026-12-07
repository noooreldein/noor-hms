/**
 * Arabic text for two different jobs:
 *
 * - `normalizeArabic` folds the letters people type differently (أ إ آ ا، ة ه،
 *   ى ي), drops tashkeel and collapses spaces, so a search matches how Arabic
 *   is actually written rather than how it was stored.
 * - `shapeArabic` / `toVisualOrder` produce the joined, right-to-left glyph
 *   string a PDF has to draw, because a canvas does no shaping of its own.
 */
import bidiFactory from 'bidi-js';
import { ARABIC_FORMS, LAM_ALEF } from './arabic-forms';

/** Harakat, tanween, shadda, sukun, superscript alef, tatweel. */
const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const LETTER_FOLD: Record<string, string> = {
  '\u0623': '\u0627', // أ -> ا
  '\u0625': '\u0627', // إ -> ا
  '\u0622': '\u0627', // آ -> ا
  '\u0671': '\u0627', // ٱ -> ا
  '\u0629': '\u0647', // ة -> ه
  '\u0649': '\u064A', // ى -> ي
  '\u0624': '\u0648', // ؤ -> و
  '\u0626': '\u064A', // ئ -> ي
};

/** Search key for Arabic (and Latin) text: same spelling, one form. */
export function normalizeArabic(input: string): string {
  return input
    .replace(DIACRITICS, '')
    .replace(/[\u0623\u0625\u0622\u0671\u0629\u0649\u0624\u0626]/g, (c) => LETTER_FOLD[c] ?? c)
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Digits only, for phone numbers. */
export function normalizePhone(input: string): string {
  return (input ?? '').replace(/[^\d]/g, '');
}

const isDiacritic = (ch: string) => new RegExp(`^${DIACRITICS.source}$`).test(ch);
const joinsForward = (ch: string) => !!ARABIC_FORMS[ch]?.initial;

/**
 * Map every Arabic letter to the shape it takes in its position: isolated,
 * initial, medial or final, with lam-alef as a single ligature.
 * Output stays in logical order; `toVisualOrder` puts it on the page.
 */
export function shapeArabic(text: string): string {
  const chars = [...text];
  const out: string[] = [];

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (isDiacritic(ch)) { out.push(ch); continue; }

    // lam followed by an alef is one glyph, not two letters
    const pair = ch === '\u0644' ? chars[i + 1] && LAM_ALEF[ch + chars[i + 1]] : undefined;
    if (pair) {
      let p = out.length - 1;
      while (p >= 0 && isDiacritic(out[p])) p--;
      out.push(joinsForward(p >= 0 ? out[p] : '') ? pair.final : pair.isolated);
      i++;
      continue;
    }

    const forms = ARABIC_FORMS[ch];
    if (!forms) { out.push(ch); continue; }

    let p = i - 1;
    while (p >= 0 && isDiacritic(chars[p])) p--;
    let n = i + 1;
    while (n < chars.length && isDiacritic(chars[n])) n++;

    const connectsToPrevious = joinsForward(p >= 0 ? chars[p] : '');
    const next = n < chars.length ? chars[n] : '';
    const connectsToNext = !!ARABIC_FORMS[next]?.final || next === '\u0644';

    if (connectsToPrevious && connectsToNext && forms.medial) out.push(forms.medial);
    else if (connectsToPrevious && forms.final) out.push(forms.final);
    else if (connectsToNext && forms.initial) out.push(forms.initial);
    else out.push(forms.isolated);
  }

  return out.join('');
}

const bidi = bidiFactory();

const LRI = '\u2066';
const PDI = '\u2069';

/**
 * A number with its own separators ("2026-12-07", "010-1234-5678",
 * "INV-2026-0042", "250.00") is one left-to-right unit. The bidi algorithm
 * treats a hyphen as a separator between two numbers and can split the run, so
 * each such token is wrapped in an explicit LTR isolate before reordering and
 * the isolate marks are removed afterwards. Without this a hyphenated date
 * prints as 07-12-2026 and a phone number as 5678-1234-010.
 */
const LTR_TOKEN = /^[A-Za-z0-9][A-Za-z0-9\/\-.:_,%]*/;
const hasLetter = (text: string) => /[A-Za-z]/.test(text);

/**
 * A number with its own separators ("2026-12-07", "010-1234-5678",
 * "INV-2026-0042", "250.00") is one left-to-right unit, and so is a Latin
 * phrase ("Paracetamol 500 mg", "acute pharyngitis"). The bidi algorithm treats
 * a hyphen as a separator between two numbers and can split the run, so each
 * such unit is wrapped in an explicit LTR isolate before reordering and the
 * isolate marks are removed afterwards. Without this a hyphenated date prints
 * as 07-12-2026 and a phone number as 5678-1234-010.
 */
export function isolateLtrRuns(text: string): string {
  const chars = [...text];
  const out: string[] = [];
  let i = 0;
  while (i < chars.length) {
    const rest = chars.slice(i).join('');
    const match = LTR_TOKEN.exec(rest);
    if (!match) { out.push(chars[i]); i++; continue; }

    let unit = match[0];
    let consumed = [...unit].length;
    // What follows stays inside the unit while it would otherwise be reordered
    // around the number: any Latin word ("500 mg", "38.5 °C"), and, once the
    // unit already has a letter in it, the rest of a Latin phrase
    // ("acute pharyngitis"). An Arabic word after a bare number ends it, so
    // "2026-12-07 بتاريخ" keeps the date whole and the word after it in place.
    for (;;) {
      const tail = chars.slice(i + consumed).join('');
      const spaced = /^[ \u00A0]([A-Za-z0-9][A-Za-z0-9\/\-.:_,%]*)/.exec(tail);
      if (!spaced) break;
      const next = spaced[1];
      const latinWord = /^[A-Za-z%][A-Za-z%]*$/.test(next);
      if (!latinWord && !hasLetter(unit)) break;
      unit += ` ${next}`;
      consumed += 1 + [...next].length;
    }
    out.push(`${LRI}${unit}${PDI}`);
    i += consumed;
  }
  return out.join('');
}

/** Right-to-left visual order, ready to be drawn left to right. */
export function toVisualOrder(text: string, baseDirection: 'rtl' | 'ltr' = 'rtl'): string {
  const isolated = isolateLtrRuns(text);
  return bidi
    .getReorderedString(isolated, bidi.getEmbeddingLevels(isolated, baseDirection))
    .replace(/[\u2066\u2067\u2068\u2069]/g, '');
}

/** The full pipeline for one line of a PDF. */
export function shapeForPdf(text: string): string {
  return toVisualOrder(shapeArabic(text));
}
