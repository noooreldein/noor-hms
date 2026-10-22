import { describe, expect, it } from 'vitest';
import { generatePairingCode, hashPairingCode, isValidEgyptianPhone, toE164 } from '../whatsapp';

describe('whatsapp helpers', () => {
  it('normalizes Egyptian numbers to E.164', () => {
    expect(toE164('01012345678')).toBe('+201012345678');
    expect(toE164('+201012345678')).toBe('+201012345678');
    expect(toE164('00201012345678')).toBe('+201012345678');
  });
  it('validates Egyptian mobiles', () => {
    expect(isValidEgyptianPhone('01012345678')).toBe(true);
    expect(isValidEgyptianPhone('01234567')).toBe(false);
  });
  it('generates 6-digit pairing codes and hashes them', () => {
    const code = generatePairingCode();
    expect(code).toMatch(/^\d{6}$/);
    expect(hashPairingCode(code)).toHaveLength(64);
    expect(hashPairingCode(code)).not.toBe(code);
  });
});
