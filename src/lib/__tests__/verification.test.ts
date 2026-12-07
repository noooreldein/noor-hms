import { describe, expect, it } from 'vitest';
import {
  createVerificationToken, hashVerificationToken, isVerificationTokenExpired, verificationLink,
} from '../verification';

describe('email verification tokens', () => {
  it('stores only a hash, and the hash matches the token', () => {
    const { token, hash } = createVerificationToken();
    expect(token).toHaveLength(64);
    expect(hash).not.toBe(token);
    expect(hashVerificationToken(token)).toBe(hash);
  });

  it('issues a fresh token each time', () => {
    expect(createVerificationToken().token).not.toBe(createVerificationToken().token);
  });

  it('expires after 24 hours', () => {
    const { expiresAt } = createVerificationToken(Date.parse('2026-01-01T00:00:00Z'));
    expect(isVerificationTokenExpired(expiresAt, new Date('2026-01-01T23:59:00Z'))).toBe(false);
    expect(isVerificationTokenExpired(expiresAt, new Date('2026-01-02T00:01:00Z'))).toBe(true);
    expect(isVerificationTokenExpired(null)).toBe(true);
  });

  it('builds an absolute link without doubling slashes', () => {
    expect(verificationLink('https://clinic.example/', 'abc')).toBe('https://clinic.example/patient/verify?token=abc');
  });
});
