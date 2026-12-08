import { describe, expect, it } from 'vitest';
import { decidePatientLink, emailsMatch } from '../patient-link';

const verified = { id: 'acct-1', email: 'sara@example.com', emailVerifiedAt: new Date('2026-01-01') };
const unverified = { id: 'acct-1', email: 'sara@example.com', emailVerifiedAt: null };

const record = (over: Partial<{ id: string; patientUserId: string | null; email: string | null }> = {}) => ({
  id: 'pat-1', patientUserId: null, email: 'sara@example.com', ...over,
});

describe('patient record linking gate', () => {
  it('creates a record when the clinic has none', () => {
    expect(decidePatientLink(verified, null)).toEqual({ kind: 'create', reason: 'no-record' });
  });

  it('refuses to bind an unverified account to an existing record', () => {
    // the hijack: register with the victim's email, book at the same clinic
    expect(decidePatientLink(unverified, record())).toEqual({ kind: 'create', reason: 'unverified' });
  });

  it('binds a verified account to an unowned record with the same email', () => {
    expect(decidePatientLink(verified, record())).toEqual({ kind: 'bind' });
  });

  it('never binds to a record another account already owns', () => {
    expect(decidePatientLink(verified, record({ patientUserId: 'acct-other' })))
      .toEqual({ kind: 'create', reason: 'owned-by-other' });
    expect(decidePatientLink(unverified, record({ patientUserId: 'acct-other' })))
      .toEqual({ kind: 'create', reason: 'owned-by-other' });
  });

  it('reuses the record the account already owns', () => {
    expect(decidePatientLink(verified, record({ patientUserId: 'acct-1' }))).toEqual({ kind: 'use-existing' });
  });

  it('does not bind on a different email', () => {
    expect(decidePatientLink(verified, record({ email: 'someone@else.com' })))
      .toEqual({ kind: 'create', reason: 'no-record' });
  });

  it('compares emails case-insensitively and trims', () => {
    expect(emailsMatch(' Sara@Example.com ', 'sara@example.com')).toBe(true);
    expect(emailsMatch(null, 'sara@example.com')).toBe(false);
    expect(emailsMatch('a@b.com', 'a@b.co')).toBe(false);
  });
});
