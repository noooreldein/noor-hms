import { describe, expect, it } from 'vitest';
import { changedFields, pickAuditFields } from '../audit';

describe('audit field selection', () => {
  it('keeps the fields that matter for a patient', () => {
    const picked = pickAuditFields('Patient', {
      id: 'p1', name: 'Sara', phone: '01000000000', email: 's@x.com', notes: 'حساسية',
      passwordHash: 'should-not-appear', clinicId: 'c1',
    });
    expect(picked).toMatchObject({ name: 'Sara', phone: '01000000000', email: 's@x.com' });
    expect(picked).not.toHaveProperty('passwordHash');
    expect(picked).not.toHaveProperty('clinicId');
  });

  it('never copies attachment bytes into the log', () => {
    const picked = pickAuditFields('MedicalAttachment', {
      id: 'a1', patientId: 'p1', kind: 'LAB', name: 'cbc.pdf',
      mimeType: 'application/pdf', data: 'JVBERi0xLjQK...', notes: null,
    });
    expect(picked).not.toHaveProperty('data');
    expect(picked).toMatchObject({ kind: 'LAB', name: 'cbc.pdf' });
  });

  it('records only the fields that changed', () => {
    const before = pickAuditFields('Patient', { name: 'Sara', phone: '0100', notes: null });
    const after = pickAuditFields('Patient', { name: 'Sara Ahmed', phone: '0100', notes: null });
    const diff = changedFields(before, after);
    expect(diff.before).toEqual({ name: 'Sara' });
    expect(diff.after).toEqual({ name: 'Sara Ahmed' });
  });

  it('returns null for a missing row', () => {
    expect(pickAuditFields('Invoice', null)).toBeNull();
  });
});
