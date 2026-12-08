import { describe, expect, it } from 'vitest';
import { fmtDateLong } from '@/lib/format';

/** A patient reads this in WhatsApp with nobody to ask, so it must be exact. */
describe('fmtDateLong', () => {
  const instant = new Date('2026-12-09T07:00:00Z');

  it('spells the weekday, month and year out', () => {
    const text = fmtDateLong(instant, 'Africa/Cairo');
    expect(text).toContain('2026');
    expect(text).toContain('ديسمبر');
    expect(text).toContain('الأربعاء');
    expect(text).toContain('9');
  });

  it('never prints an ambiguous slash date', () => {
    expect(fmtDateLong(instant, 'Africa/Cairo')).not.toMatch(/\d\/\d/);
  });

  it('keeps Western digits', () => {
    expect(fmtDateLong(instant, 'Africa/Cairo')).not.toMatch(/[\u0660-\u0669\u06F0-\u06F9]/);
  });

  it('reads the day in the clinic timezone, not UTC', () => {
    // 22:30 UTC on the 9th is already the 10th in Cairo
    const late = new Date('2026-12-09T22:30:00Z');
    expect(fmtDateLong(late, 'Africa/Cairo')).toContain('10');
    expect(fmtDateLong(late, 'UTC')).toContain('9');
  });

  it('isolates the run so a right-to-left line cannot reorder it', () => {
    const text = fmtDateLong(instant, 'Africa/Cairo');
    expect(text.startsWith('\u2066')).toBe(true);
    expect(text.endsWith('\u2069')).toBe(true);
  });

  it('falls back instead of printing Invalid Date', () => {
    expect(fmtDateLong(null)).toBe('—');
    expect(fmtDateLong('not a date')).toBe('—');
  });
});
