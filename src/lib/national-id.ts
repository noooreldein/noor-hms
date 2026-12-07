/**
 * Egyptian national ID (الرقم القومي): 14 digits.
 *
 *   1      century (2 = 1900s, 3 = 2000s)
 *   2-7    date of birth YYMMDD
 *   8-9    governorate of birth
 *   10-13  serial; the 13th digit encodes gender (odd = male, even = female)
 *   14     check digit
 *
 * What is enforced, and what is only reported:
 *  - Everything that cannot be true is refused: length, non-digits, a century
 *    digit that is not 2 or 3, a date that does not exist or is in the future,
 *    a governorate code that is not on the list.
 *  - The last digit is NOT enforced. The Egyptian authorities never published
 *    the algorithm; the weighted mod-11 scheme below is a community
 *    reverse-engineering, and a mismatch does not prove an ID is false. Refusing
 *    a real patient at the desk over it would be worse than storing it, so the
 *    result is reported as `checksumOk` and the caller decides.
 *
 * Governorate codes cross-checked against two independent sources: the
 * Wikipedia article "Egyptian National Identity Card" and the governorate table
 * at national-id.utilarium.app.
 */

export const GOVERNORATES: Record<string, { ar: string; en: string }> = {
  '01': { ar: 'القاهرة', en: 'Cairo' },
  '02': { ar: 'الإسكندرية', en: 'Alexandria' },
  '03': { ar: 'بورسعيد', en: 'Port Said' },
  '04': { ar: 'السويس', en: 'Suez' },
  '11': { ar: 'دمياط', en: 'Damietta' },
  '12': { ar: 'الدقهلية', en: 'Dakahlia' },
  '13': { ar: 'الشرقية', en: 'Sharqia' },
  '14': { ar: 'القليوبية', en: 'Qalyubia' },
  '15': { ar: 'كفر الشيخ', en: 'Kafr El Sheikh' },
  '16': { ar: 'الغربية', en: 'Gharbia' },
  '17': { ar: 'المنوفية', en: 'Monufia' },
  '18': { ar: 'البحيرة', en: 'Beheira' },
  '19': { ar: 'الإسماعيلية', en: 'Ismailia' },
  '21': { ar: 'الجيزة', en: 'Giza' },
  '22': { ar: 'بني سويف', en: 'Beni Suef' },
  '23': { ar: 'الفيوم', en: 'Fayoum' },
  '24': { ar: 'المنيا', en: 'Minya' },
  '25': { ar: 'أسيوط', en: 'Asyut' },
  '26': { ar: 'سوهاج', en: 'Sohag' },
  '27': { ar: 'قنا', en: 'Qena' },
  '28': { ar: 'أسوان', en: 'Aswan' },
  '29': { ar: 'الأقصر', en: 'Luxor' },
  '31': { ar: 'البحر الأحمر', en: 'Red Sea' },
  '32': { ar: 'الوادي الجديد', en: 'New Valley' },
  '33': { ar: 'مطروح', en: 'Matruh' },
  '34': { ar: 'شمال سيناء', en: 'North Sinai' },
  '35': { ar: 'جنوب سيناء', en: 'South Sinai' },
  '88': { ar: 'خارج الجمهورية', en: 'Born abroad' },
};

/** Community reverse-engineered weights, digits 1..13. */
const WEIGHTS = [2, 7, 6, 5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

const ARABIC_INDIC = /[\u0660-\u0669\u06F0-\u06F9]/g;

/** Arabic-Indic (٠-٩) and extended Arabic-Indic (۰-۹) digits to ASCII. */
export function foldArabicDigits(input: string): string {
  return String(input ?? '').replace(ARABIC_INDIC, (d) => {
    const code = d.codePointAt(0)!;
    const base = code >= 0x06F0 ? 0x06F0 : 0x0660;
    return String(code - base);
  });
}

/** Accepts Arabic-Indic digits, spaces and hyphens; returns bare ASCII digits. */
export function normalizeNationalIdInput(input: unknown): string {
  return foldArabicDigits(String(input ?? '')).replace(/[\s\-_.]/g, '');
}

/** The unofficial check digit for the first 13 digits. */
export function checkDigitOf(first13: string): number {
  let sum = 0;
  for (let i = 0; i < 13; i++) sum += Number(first13[i]) * WEIGHTS[i];
  const rest = 11 - (sum % 11);
  return rest === 10 || rest === 11 ? 0 : rest;
}

export interface NationalIdInfo {
  nationalId: string;
  birthDate: string;
  gender: 'MALE' | 'FEMALE';
  governorateCode: string;
  governorateAr: string;
  governorateEn: string;
  serial: string;
  checkDigit: number;
  checksumOk: boolean;
}

export type NationalIdResult =
  | { ok: true; info: NationalIdInfo }
  | { ok: false; error: string };

function realDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const pad = (n: number, size = 2) => String(n).padStart(size, '0');

export function parseNationalId(input: unknown): NationalIdResult {
  const value = normalizeNationalIdInput(input);
  if (!value) return { ok: false, error: 'الرقم القومي مطلوب' };
  if (!/^\d+$/.test(value)) return { ok: false, error: 'الرقم القومي أرقام فقط (١٤ رقماً)' };
  if (value.length !== 14) return { ok: false, error: `الرقم القومي ١٤ رقماً — المدخل ${value.length}` };

  const centuryDigit = value[0];
  if (centuryDigit !== '2' && centuryDigit !== '3') {
    return { ok: false, error: 'الخانة الأولى من الرقم القومي لازم تكون 2 (مواليد ١٩٠٠) أو 3 (مواليد ٢٠٠٠)' };
  }
  const century = centuryDigit === '2' ? 1900 : 2000;
  const year = century + Number(value.slice(1, 3));
  const month = Number(value.slice(3, 5));
  const day = Number(value.slice(5, 7));

  if (!realDate(year, month, day)) {
    return { ok: false, error: 'تاريخ الميلاد داخل الرقم القومي غير صحيح' };
  }
  const birthDate = `${year}-${pad(month)}-${pad(day)}`;
  const today = new Date();
  const todayKey = `${today.getUTCFullYear()}-${pad(today.getUTCMonth() + 1)}-${pad(today.getUTCDate())}`;
  if (birthDate > todayKey) {
    return { ok: false, error: 'تاريخ الميلاد داخل الرقم القومي في المستقبل' };
  }

  const governorateCode = value.slice(7, 9);
  const governorate = GOVERNORATES[governorateCode];
  if (!governorate) {
    return { ok: false, error: `كود المحافظة (${governorateCode}) غير معروف في الرقم القومي` };
  }

  const serial = value.slice(9, 13);
  const genderDigit = Number(value[12]);
  const checkDigit = Number(value[13]);

  return {
    ok: true,
    info: {
      nationalId: value,
      birthDate,
      gender: genderDigit % 2 === 1 ? 'MALE' : 'FEMALE',
      governorateCode,
      governorateAr: governorate.ar,
      governorateEn: governorate.en,
      serial,
      checkDigit,
      checksumOk: checkDigitOf(value.slice(0, 13)) === checkDigit,
    },
  };
}

/** Convenience for forms: the stored value, or a message to show. */
export function nationalIdOrError(input: unknown): { nationalId: string; info: NationalIdInfo } | { error: string } {
  const result = parseNationalId(input);
  return result.ok ? { nationalId: result.info.nationalId, info: result.info } : { error: result.error };
}
