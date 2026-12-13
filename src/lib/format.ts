/**
 * How numbers and dates are written on screen.
 *
 * Two rules hold everywhere in the UI:
 *
 * 1. Western digits (0-9). Arabic-Indic digits (٠١٢…) read fine in prose but a
 *    price, a phone number, an invoice number and a date have to match what the
 *    printed PDF says, and the PDF is drawn with Western digits. Mixed digits
 *    on the same screen are what makes a clinic distrust the total.
 * 2. One explicit date format, `dd/mm/yyyy` (and `dd/mm/yyyy HH:mm` with time),
 *    the same one the PDFs print. `toLocaleDateString` follows the browser's
 *    locale, so the same field shows 12/07/2026 to one receptionist and
 *    07/12/2026 to another.
 *
 * Input is the opposite case: a person may type Arabic-Indic digits, and
 * `foldDigits` turns them into ASCII before anything is parsed or saved.
 */

const ARABIC_INDIC = /[\u0660-\u0669]/g;
const EXTENDED_ARABIC_INDIC = /[\u06F0-\u06F9]/g;
/** Arabic decimal separator (U+066B) and thousands separator (U+066C). */
const ARABIC_SEPARATORS: Record<string, string> = { '\u066B': '.', '\u066C': ',' };

/** Every Arabic-Indic or Persian digit in the string becomes an ASCII digit. */
export function foldDigits(input: unknown): string {
  return String(input ?? '')
    .replace(ARABIC_INDIC, ch => String(ch.charCodeAt(0) - 0x0660))
    .replace(EXTENDED_ARABIC_INDIC, ch => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[\u066B\u066C]/g, ch => ARABIC_SEPARATORS[ch] ?? ch);
}

/** True when the text contains digits a person typed in Arabic-Indic form. */
export function hasArabicDigits(input: unknown): boolean {
  const text = String(input ?? '');
  return /[\u0660-\u0669\u06F0-\u06F9]/.test(text);
}

/**
 * A doctor's name as it is printed: "د. سارة". The honorific is added here and
 * nowhere else, so a name that already carries it ("د. سارة" typed into the
 * doctors form) does not come out as "د. د. سارة".
 */
export function doctorName(name: string | null | undefined): string {
  let clean = String(name ?? '').trim();
  while (/^د\.?\s+/.test(clean) || /^د\.$/.test(clean)) clean = clean.replace(/^د\.?\s*/, '').trim();
  return clean ? `د. ${clean}` : '';
}

/**
 * Whole number with thousands separators, in the digits the screens read:
 * ١٢٬٣٤٠. Counts, stock and quantities go through here for the same reason
 * dates do — a page that prints 12 next to a page that prints ١٢ makes one
 * clinic look like two. Printed documents use their own Latin formatter.
 */
export function fmtInt(value: number | string | null | undefined): string {
  const n = Math.round(Number(value ?? 0) || 0);
  return toArabicDigits(n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','));
}

const pad2 = (n: number) => String(n).padStart(2, '0');

function partsOf(
  value: Date | string,
  timeZone?: string,
): { day: string; month: string; year: string; hour: string; minute: string } | null {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    ...(timeZone ? { timeZone } : {}),
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '';
  return {
    day: get('day'),
    month: get('month'),
    year: get('year'),
    hour: pad2(Number(get('hour')) % 24),
    minute: get('minute'),
  };
}

/** 07/12/2026 — the same format the printed documents use. */
export function fmtDate(value: Date | string | null | undefined, timeZone?: string): string {
  if (value == null || value === '') return '—';
  const p = partsOf(value, timeZone);
  return p ? toArabicDigits(`${p.day}/${p.month}/${p.year}`) : '—';
}

/**
 * 07/12/2026 14:05
 *
 * Wrapped in an LTR isolate: in a right-to-left line the date and the time are
 * two runs and the browser would draw them time-first, so the same instant read
 * as "14:05 07/12/2026" — which looks like a different value on a screen the
 * clinic reads all day.
 */
export function fmtDateTime(value: Date | string | null | undefined, timeZone?: string): string {
  if (value == null || value === '') return '—';
  const p = partsOf(value, timeZone);
  return p ? `\u2066${toArabicDigits(`${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`)}\u2069` : '—';
}

/**
 * الأربعاء 9 ديسمبر 2026 — a date a patient cannot misread.
 *
 * A reminder leaves the clinic and lands in someone's WhatsApp, where "09/12"
 * could be the ninth of December or the twelfth of September and there is no
 * receptionist to ask. So the patient-facing text spells the weekday, the month
 * and the year out. Digits stay Western and the whole run is isolated so the
 * order survives a right-to-left line.
 */
export function fmtDateLong(value: Date | string | null | undefined, timeZone?: string): string {
  if (value == null || value === '') return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const text = new Intl.DateTimeFormat('ar-EG-u-ca-gregory-nu-latn', {
    ...(timeZone ? { timeZone } : {}),
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(date).replace(/،/g, ' ').replace(/\s+/g, ' ').trim();
  return `\u2066${text}\u2069`;
}

/** 14:05 */
export function fmtTime(value: Date | string | null | undefined, timeZone?: string): string {
  if (value == null || value === '') return '—';
  const p = partsOf(value, timeZone);
  return p ? toArabicDigits(`${p.hour}:${p.minute}`) : '—';
}

/**
 * 14:05 with Latin digits, for text that leaves the building.
 *
 * The rule for numerals, in one place: dates and money on a screen are
 * Arabic-Indic, dates and money on a printed document or in a message sent to a
 * patient are Latin — the same reason the invoice number is Latin, because the
 * number on the paper has to be the number the bank and the tax authority read.
 * A component never decides this for itself; it calls the formatter for the
 * surface it is drawing.
 */
export function fmtTimeLatin(value: Date | string | null | undefined, timeZone?: string): string {
  if (value == null || value === '') return '—';
  const p = partsOf(value, timeZone);
  return p ? `${p.hour}:${p.minute}` : '—';
}

/** dd/mm/yyyy for a date input, from the yyyy-mm-dd the API speaks. */
const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/**
 * ASCII digits to the Arabic-Indic ones the screens read.
 *
 * The clinic reads dates and times in ٠١٢٣ across every list it prints, so a
 * field that showed 14/12/2026 next to a list showing ١٤/١٢/٢٠٢٦ made the same
 * day look like two. Display only: the parser folds both back to ASCII.
 */
export function toArabicDigits(value: string | number | null | undefined): string {
  return String(value ?? '').replace(/[0-9]/g, d => ARABIC_INDIC_DIGITS[Number(d)]);
}

export function isoToDdMmYyyy(iso: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? '').trim());
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

/**
 * Read what a person typed into a date field and return yyyy-mm-dd.
 * Accepts dd/mm/yyyy (with . or - as separators, Arabic-Indic digits too) and
 * yyyy-mm-dd. Returns null when the text is not a real calendar date, so the
 * caller can show an error instead of saving a guessed date.
 */
export function ddMmYyyyToIso(input: unknown): string | null {
  const text = foldDigits(input).trim().replace(/[.\-]/g, '/');
  if (!text) return '';
  let day: number, month: number, year: number;
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  const ymd = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(text);
  if (dmy) { day = Number(dmy[1]); month = Number(dmy[2]); year = Number(dmy[3]); }
  else if (ymd) { year = Number(ymd[1]); month = Number(ymd[2]); day = Number(ymd[3]); }
  else return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** Today's calendar date in the given zone, as yyyy-mm-dd. */
export function todayIsoInZone(timeZone?: string): string {
  const p = partsOf(new Date(), timeZone);
  return p ? `${p.year}-${p.month}-${p.day}` : new Date().toISOString().slice(0, 10);
}
