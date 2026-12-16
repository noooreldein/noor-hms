import { describe, expect, it } from 'vitest';
import { transliterate } from '../lab/transliterate';

describe('transliteration for the English half of a report', () => {
  it('leaves no Arabic script behind', () => {
    const out = transliterate('د. كريم عبد الله');
    expect(out).not.toMatch(/[\u0600-\u06FF]/);
    expect(out.length).toBeGreaterThan(4);
  });

  it('keeps the honorific and capitalises words', () => {
    // «د.» is «Dr.», not a truncated «D.»
    expect(transliterate('د. هالة كامل')).toMatch(/^Dr\. /);
  });

  it('returns an empty string for nothing, rather than "null"', () => {
    expect(transliterate(null)).toBe('');
    expect(transliterate(undefined)).toBe('');
  });

  it('leaves a Latin name alone', () => {
    expect(transliterate('Cobas c311')).toBe('Cobas c311');
  });
});
