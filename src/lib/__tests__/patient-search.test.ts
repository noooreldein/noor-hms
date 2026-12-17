import { describe, expect, it } from 'vitest';
import { buildPatientWrite, patientSearchConditions, searchNameKey, searchPhoneKey } from '../patient-search';
import { checkDigitOf } from '../national-id';

describe('search keys fold how people actually type', () => {
  it('treats أ إ آ ا as one letter', () => {
    expect(searchNameKey('أحمد')).toBe(searchNameKey('احمد'));
    expect(searchNameKey('إبراهيم')).toBe(searchNameKey('ابراهيم'));
    expect(searchNameKey('آمنة')).toBe(searchNameKey('امنه'));
  });

  it('treats ة/ه and ى/ي as one letter', () => {
    expect(searchNameKey('فاطمة')).toBe(searchNameKey('فاطمه'));
    expect(searchNameKey('مصطفى')).toBe(searchNameKey('مصطفي'));
  });

  it('drops tashkeel and tatweel', () => {
    expect(searchNameKey('مُحَمَّد')).toBe('محمد');
    expect(searchNameKey('محـــمد')).toBe('محمد');
  });

  it('collapses extra spaces and stray punctuation', () => {
    expect(searchNameKey('  محمد   أحمد ')).toBe('محمد احمد');
    expect(searchNameKey('محمد، أحمد')).toBe('محمد احمد');
  });

  it('reads Arabic-Indic digits', () => {
    expect(searchPhoneKey('٠١٠٠١٢٣٤٥٦٧')).toBe('01001234567');
    expect(searchNameKey('محمد ٢')).toBe('محمد 2');
  });

  it('reduces a phone number to digits whatever separators are used', () => {
    expect(searchPhoneKey('010-1234-5678')).toBe('01012345678');
    expect(searchPhoneKey('010 1234 5678')).toBe('01012345678');
    expect(searchPhoneKey('+20 101 234 5678')).toBe('201012345678');
  });

  it('builds one indexed condition per identifier', () => {
    expect(patientSearchConditions('')).toEqual([]);
    expect(patientSearchConditions('   ')).toEqual([]);
    expect(patientSearchConditions('أحمد')).toEqual([{ nameNorm: { contains: 'احمد' } }]);
    const digits = patientSearchConditions('0101');
    expect(digits).toEqual([
      { nameNorm: { contains: '0101' } },
      { phoneNorm: { startsWith: '0101' } },
      { nationalId: { startsWith: '0101' } },
      // the file number is quoted on the phone, so a number typed at reception finds the patient
      { fileNo: 101 },
    ]);
  });
});

describe('patient write with a national ID', () => {
  const first13 = '3010101012345';
  const valid = first13 + String(checkDigitOf(first13));

  it('normalizes the ID before storing it', () => {
    const spaced = valid.replace(/^(.{7})/, '$1-');
    const result = buildPatientWrite({ name: 'محمد', phone: '010', nationalId: spaced });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.nationalId).toBe(valid);
    expect(result.warnings).toEqual([]);
  });

  it('accepts Arabic-Indic digits pasted into the field', () => {
    const arabic = valid.replace(/\d/g, d => String.fromCharCode(0x0660 + Number(d)));
    const result = buildPatientWrite({ name: 'محمد', nationalId: arabic });
    expect(result.ok && result.data.nationalId).toBe(valid);
  });

  it('derives date of birth and gender from the ID when they are missing', () => {
    const result = buildPatientWrite({ name: 'محمد', nationalId: valid });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect((result.data.birthDate as Date).toISOString().slice(0, 10)).toBe('2001-01-01');
    // 13th digit is 5 (odd) -> male, stored as M: the ID parser says MALE, the
    // clinic stores one vocabulary, and the screen reads it through genderLabel
    expect(result.data.gender).toBe('M');
  });

  it('accepts every spelling a form or an import can produce, and stores one', () => {
    // the three spellings that had accumulated in the database before this existed:
    // the parser's MALE/FEMALE, the seed's M/F, and the Arabic word a form sent
    for (const [typed, stored] of [['M', 'M'], ['MALE', 'M'], ['ذكر', 'M'], ['F', 'F'], ['FEMALE', 'F'], ['أنثى', 'F'], ['انثى', 'F']]) {
      const r = buildPatientWrite({ name: 'سارة', gender: typed });
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.data.gender).toBe(stored);
    }
  });

  it('keeps the typed value and warns when it disagrees with the ID', () => {
    const result = buildPatientWrite({ name: 'محمد', nationalId: valid, birthDate: '1990-05-05', gender: 'FEMALE' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings[0]).toMatch(/1990-05-05/);
    expect((result.data.birthDate as Date).toISOString().slice(0, 10)).toBe('1990-05-05');
  });

  it('refuses an impossible ID with an Arabic message', () => {
    const result = buildPatientWrite({ name: 'محمد', nationalId: '123' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/14/);
  });

  it('warns but saves when the unofficial check digit does not match', () => {
    const wrong = first13 + String((Number(valid[13]) + 1) % 10);
    const result = buildPatientWrite({ name: 'محمد', nationalId: wrong });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.nationalId).toBe(wrong);
    expect(result.warnings[0]).toMatch(/رقم التحقق/);
  });

  it('leaves untouched fields alone on a partial update', () => {
    const result = buildPatientWrite({ notes: 'ملاحظة' }, { partial: true });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toEqual({ notes: 'ملاحظة' });
  });

  it('still requires a name on create', () => {
    const result = buildPatientWrite({ name: '  ' });
    expect(result.ok).toBe(false);
  });
});
