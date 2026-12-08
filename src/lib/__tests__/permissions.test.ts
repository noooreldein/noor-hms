import { describe, expect, it } from 'vitest';
import { canDelete, canPostAsDoctor, PROTECTED_DELETES } from '../permissions';

describe('role enforcement', () => {
  it('blocks an assistant from deleting protected records', () => {
    for (const entity of PROTECTED_DELETES) {
      expect(canDelete('ASSISTANT', entity)).toBe(false);
    }
  });

  it('lets owners and doctors delete', () => {
    for (const entity of PROTECTED_DELETES) {
      expect(canDelete('OWNER', entity)).toBe(true);
      expect(canDelete('DOCTOR', entity)).toBe(true);
    }
  });

  it('treats an unknown role as unprivileged', () => {
    expect(canDelete('PATIENT', 'patient')).toBe(false);
    expect(canDelete('', 'invoice')).toBe(false);
  });

  it('keeps assistants out of the doctor side of a patient conversation', () => {
    expect(canPostAsDoctor('ASSISTANT')).toBe(false);
    expect(canPostAsDoctor('DOCTOR')).toBe(true);
    expect(canPostAsDoctor('OWNER')).toBe(true);
  });
});
