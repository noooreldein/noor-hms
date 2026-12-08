import { describe, expect, it } from 'vitest';
import { patientSessionStillValid, sessionFromAccount, sessionStillValid } from '../session-policy';

const payload = { userId: 'u1', clinicId: 'c1', email: 'doc@clinic.com', role: 'DOCTOR', sv: 3 };
const account = {
  id: 'u1', clinicId: 'c1', email: 'doc@clinic.com', role: 'DOCTOR',
  sessionVersion: 3, deletedAt: null,
};

describe('session validity', () => {
  it('accepts a live account with a matching version', () => {
    expect(sessionStillValid(payload, account)).toBe(true);
  });

  it('rejects a token whose account no longer exists', () => {
    expect(sessionStillValid(payload, null)).toBe(false);
  });

  it('rejects a removed member immediately', () => {
    expect(sessionStillValid(payload, { ...account, deletedAt: new Date() })).toBe(false);
  });

  it('rejects every old token after the version is bumped', () => {
    expect(sessionStillValid(payload, { ...account, sessionVersion: 4 })).toBe(false);
  });

  it('rebuilds the session from the live row, not the token', () => {
    const live = sessionFromAccount({ ...account, role: 'ASSISTANT' });
    expect(live.role).toBe('ASSISTANT');
    expect(live.sv).toBe(3);
  });

  it('applies the same version rule to patient accounts', () => {
    expect(patientSessionStillValid(payload, { id: 'u1', email: 'p@x.com', sessionVersion: 3 })).toBe(true);
    expect(patientSessionStillValid(payload, { id: 'u1', email: 'p@x.com', sessionVersion: 2 })).toBe(false);
    expect(patientSessionStillValid(payload, null)).toBe(false);
  });
});
