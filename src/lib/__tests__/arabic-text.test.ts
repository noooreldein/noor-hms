import { describe, expect, it } from 'vitest';
import { isolateLtrRuns, normalizeArabic, normalizePhone, shapeArabic, shapeForPdf, toVisualOrder } from '../arabic-text';

describe('search normalization', () => {
  it('folds the letters people type differently', () => {
    expect(normalizeArabic('أحمد')).toBe(normalizeArabic('احمد'));
    expect(normalizeArabic('إبراهيم')).toBe(normalizeArabic('ابراهيم'));
    expect(normalizeArabic('آمنة')).toBe(normalizeArabic('امنه'));
    expect(normalizeArabic('فاطمة')).toBe(normalizeArabic('فاطمه'));
    expect(normalizeArabic('مصطفى')).toBe(normalizeArabic('مصطفي'));
  });

  it('drops tashkeel and tatweel', () => {
    expect(normalizeArabic('مُحَمَّد')).toBe('محمد');
    expect(normalizeArabic('مــحــمــد')).toBe('محمد');
  });

  it('collapses spaces and trims', () => {
    expect(normalizeArabic('  أحمد   سمير  ')).toBe('احمد سمير');
  });

  it('keeps Latin search case-insensitive', () => {
    expect(normalizeArabic('Paracetamol')).toBe('paracetamol');
  });

  it('strips phone formatting', () => {
    expect(normalizePhone('010-1234-5678')).toBe('01012345678');
    expect(normalizePhone('+20 100 123 4567')).toBe('201001234567');
  });
});

describe('PDF shaping', () => {
  it('picks the right form for every letter position', () => {
    // ر isolated, و final, ش medial, ت medial, ة isolated
    expect(shapeArabic('روشتة')).toBe('\uFEAD\uFEED\uFEB7\uFE98\uFE94');
    expect(shapeArabic('ب')).toBe('\uFE8F');
  });

  it('joins lam-alef into one glyph', () => {
    expect(shapeArabic('لا')).toBe('\uFEFB');
    expect(shapeArabic('السلام')).toContain('\uFEFB');
  });

  it('leaves Latin and digits alone', () => {
    expect(shapeArabic('Paracetamol 500')).toBe('Paracetamol 500');
  });
});

/**
 * Regression: hyphenated numbers and Latin phrases must stay one left-to-right
 * unit. Before this was fixed a date printed as 07-12-2026 and a phone number as
 * 5678-1234-010, which is exactly the kind of error that gets read out over the
 * phone.
 */
describe('visual order keeps numbers and Latin phrases intact', () => {
  const keeps = (source: string, expected: string) => {
    expect(shapeForPdf(source)).toContain(expected);
  };

  it('keeps a hyphenated date', () => keeps('التاريخ: 2026-12-07', '2026-12-07'));
  it('keeps a hyphenated phone number', () => keeps('الهاتف: 010-1234-5678', '010-1234-5678'));
  it('keeps a hyphenated invoice number', () => keeps('فاتورة رقم INV-2026-0042', 'INV-2026-0042'));
  it('keeps a decimal amount', () => keeps('الإجمالي 250.00 ج.م', '250.00'));
  it('keeps a blood pressure reading', () => keeps('الضغط 120/80', '120/80'));
  it('keeps a national ID', () => keeps('رقم قومي: 30101010123456', '30101010123456'));
  it('keeps a Latin phrase in order', () => keeps('التشخيص: (acute pharyngitis)', '(acute pharyngitis)'));
  it('keeps a drug line in order', () => keeps('Paracetamol 500 mg — قرص', 'Paracetamol 500 mg'));

  it('keeps a unit word after a number in the same unit', () => {
    // "باراسيتامول 500 mg" printed as "mg 500" before this: a bare number was
    // isolated on its own and the bidi pass moved the unit word around it
    expect(isolateLtrRuns('باراسيتامول 500 mg')).toBe('باراسيتامول \u2066500 mg\u2069');
    const visual = shapeForPdf('باراسيتامول 500 mg');
    const atNumber = visual.indexOf('500');
    const atUnit = visual.indexOf('mg');
    const atArabic = visual.indexOf([...shapeArabic('باراسيتامول')].reverse().join(''));
    expect(atNumber).toBeGreaterThan(-1);
    expect(atUnit).toBeGreaterThan(atNumber);
    expect(atArabic).toBeGreaterThan(atUnit);
  });

  it('does not swallow an Arabic word that follows a bare number', () => {
    expect(isolateLtrRuns('التاريخ 2026-12-07 بتاريخ')).toBe('التاريخ \u20662026-12-07\u2069 بتاريخ');
  });

  it('wraps each left-to-right unit in an isolate and nothing else', () => {
    expect(isolateLtrRuns('التاريخ 2026-12-07')).toBe('التاريخ \u20662026-12-07\u2069');
    expect(isolateLtrRuns('Paracetamol 500 mg')).toBe('\u2066Paracetamol 500 mg\u2069');
  });

  it('leaves no isolate marks in the drawn text', () => {
    expect(shapeForPdf('الهاتف: 010-1234-5678')).not.toMatch(/[\u2066-\u2069]/);
  });

  it('reverses Arabic into right-to-left visual order', () => {
    const visual = toVisualOrder(shapeArabic('روشتة'));
    expect(visual).toBe('\uFE94\uFE98\uFEB7\uFEED\uFEAD');
  });
});
