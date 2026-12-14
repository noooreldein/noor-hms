import { describe, expect, it } from 'vitest';
import { genderLabel, normalizeGender } from '../gender';

describe('one vocabulary for a patient’s sex', () => {
  it('reads every spelling that reached the database as one of two values', () => {
    // the ID parser wrote MALE/FEMALE, the demo seed wrote M/F, and both forms wrote
    // the Arabic word — three spellings in one column, each correct where it was written
    expect(normalizeGender('M')).toBe('M');
    expect(normalizeGender('MALE')).toBe('M');
    expect(normalizeGender('ذكر')).toBe('M');
    expect(normalizeGender('F')).toBe('F');
    expect(normalizeGender('FEMALE')).toBe('F');
    expect(normalizeGender('أنثى')).toBe('F');
    expect(normalizeGender('انثى')).toBe('F');
    expect(normalizeGender(' f ')).toBe('F');
  });

  it('refuses anything else rather than storing a fourth spelling', () => {
    expect(normalizeGender('')).toBeNull();
    expect(normalizeGender(null)).toBeNull();
    expect(normalizeGender(undefined)).toBeNull();
    expect(normalizeGender('X')).toBeNull();
    expect(normalizeGender('male-ish')).toBeNull();
  });

  it('prints an Arabic word, and a dash rather than a raw code', () => {
    expect(genderLabel('M')).toBe('ذكر');
    expect(genderLabel('FEMALE')).toBe('أنثى');
    expect(genderLabel('أنثى')).toBe('أنثى');
    // the defect this exists to prevent: «M» printed under an Arabic header
    expect(genderLabel('M')).not.toBe('M');
    expect(genderLabel(null)).toBe('—');
    expect(genderLabel('X')).toBe('—');
  });
});
