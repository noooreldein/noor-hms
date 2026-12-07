import { describe, expect, it } from 'vitest';
import { checkDigitOf, normalizeNationalIdInput, parseNationalId } from '../national-id';

/** Build a structurally valid, synthetic ID (never a real person's). */
function build(opts: { century?: '2' | '3'; yy?: string; mm?: string; dd?: string; gov?: string; serial?: string; check?: number } = {}) {
  const first13 = `${opts.century ?? '3'}${opts.yy ?? '01'}${opts.mm ?? '01'}${opts.dd ?? '01'}${opts.gov ?? '01'}${opts.serial ?? '1234'}`;
  const check = opts.check ?? checkDigitOf(first13);
  return first13 + String(check);
}

describe('national ID', () => {
  it('accepts a real-shaped number and derives what it encodes', () => {
    // published example from an independent implementation: 1995-03-08, Luxor, female, check digit 1
    const result = parseNationalId('29503082904221');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.info.birthDate).toBe('1995-03-08');
    expect(result.info.governorateAr).toBe('الأقصر');
    expect(result.info.gender).toBe('FEMALE');
    expect(result.info.checkDigit).toBe(1);
    expect(result.info.checksumOk).toBe(true);
  });

  it('reads the gender from the 13th digit', () => {
    const male = parseNationalId(build({ serial: '1235' })); // 13th digit 5, odd
    const female = parseNationalId(build({ serial: '1234' })); // 13th digit 4, even
    expect(male.ok && male.info.gender).toBe('MALE');
    expect(female.ok && female.info.gender).toBe('FEMALE');
  });

  it('reads both centuries', () => {
    const old = parseNationalId(build({ century: '2', yy: '85' }));
    const modern = parseNationalId(build({ century: '3', yy: '04' }));
    expect(old.ok && old.info.birthDate.slice(0, 4)).toBe('1985');
    expect(modern.ok && modern.info.birthDate.slice(0, 4)).toBe('2004');
  });

  it('accepts Arabic-Indic digits, spaces and hyphens', () => {
    const ascii = build({ century: '2', yy: '90', mm: '12', dd: '31', gov: '21' });
    const arabic = ascii.replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)));
    expect(parseNationalId(arabic).ok).toBe(true);
    expect(parseNationalId(ascii.replace(/^(.{4})/, '$1 ')).ok).toBe(true);
    expect(parseNationalId(ascii.replace(/^(.{6})/, '$1-')).ok).toBe(true);
    expect(normalizeNationalIdInput(' ٣٠١٠١٠١ ٠١٢٣٤٥٦ ')).toBe('30101010123456');
  });

  it('refuses what cannot be true, with a reason', () => {
    const cases: [string, RegExp][] = [
      ['', /مطلوب/],
      ['123', /١٤/],
      [build().replace(/\d$/, 'x'), /أرقام/],
      ['1' + build().slice(1), /الخانة الأولى/],
      [build({ mm: '13' }), /تاريخ الميلاد/],
      [build({ dd: '32' }), /تاريخ الميلاد/],
      [build({ century: '3', yy: '99' }), /المستقبل/],
      [build({ gov: '99' }), /المحافظة/],
      [build({ gov: '00' }), /المحافظة/],
    ];
    for (const [input, pattern] of cases) {
      const result = parseNationalId(input);
      expect(result.ok, `expected rejection for "${input}"`).toBe(false);
      if (!result.ok) expect(result.error).toMatch(pattern);
    }
  });

  it('reports a checksum mismatch instead of refusing the patient', () => {
    // the official algorithm is unpublished, so a mismatch is a warning, not a rejection
    const wrongCheck = build({ check: (checkDigitOf(build().slice(0, 13)) + 1) % 10 });
    const result = parseNationalId(wrongCheck);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.info.checksumOk).toBe(false);
  });

  it('computes the documented weighted check digit', () => {
    expect(checkDigitOf('2950308290422')).toBe(1);
    expect(checkDigitOf(build().slice(0, 13))).toBe(Number(build().slice(13)));
  });
});
