import { describe, expect, it } from 'vitest';
import { checkLimit, planOf, PLANS } from '../plans';

describe('plans', () => {
  it('has 3 plans', () => {
    expect(PLANS).toHaveLength(3);
  });
  it('FREE limits patients to 100', () => {
    expect(checkLimit('FREE', 'patients', 99).ok).toBe(true);
    const res = checkLimit('FREE', 'patients', 100);
    expect(res.ok).toBe(false);
    expect(res.message).toContain('الباقة');
  });
  it('PRO allows unlimited patients', () => {
    expect(checkLimit('PRO', 'patients', 99999).ok).toBe(true);
  });
  it('falls back to FREE for unknown plans', () => {
    expect(planOf('NOPE').key).toBe('FREE');
  });
});
