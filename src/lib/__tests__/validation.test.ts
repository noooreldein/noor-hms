import { describe, expect, it } from 'vitest';
import { isEmail, isPhone, passwordIssue, required } from '../validation';

describe('validation', () => {
  it('validates emails', () => {
    expect(isEmail('a@b.com')).toBe(true);
    expect(isEmail('nope')).toBe(false);
  });
  it('validates phones', () => {
    expect(isPhone('01012345678')).toBe(true);
    expect(isPhone('123')).toBe(false);
  });
  it('rejects weak passwords', () => {
    expect(passwordIssue('short')).toBeTruthy();
    expect(passwordIssue('password')).toBeTruthy(); // no digit
    expect(passwordIssue('pass1234')).toBeNull();
  });
  it('requires non-empty strings', () => {
    expect(required('  ')).toBe(false);
    expect(required('a')).toBe(true);
  });
});
