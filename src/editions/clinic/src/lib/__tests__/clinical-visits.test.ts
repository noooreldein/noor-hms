import { describe, expect, it } from 'vitest';
import { clinicalVisits, missingNotes, visitCount } from '../clinical-visits';

const appt = (id: string, status: string, date: string, doctor = 'د. هدى') =>
  ({ id, status, date, doctor: { name: doctor, specialty: 'باطنة' } });
const note = (id: string, appointmentId: string | null, noteDate: string, doctor = 'د. هدى') =>
  ({ id, appointmentId, noteDate, createdAt: noteDate, doctor: { name: doctor, specialty: 'باطنة' } });

describe('clinicalVisits', () => {
  it('counts the visits that happened, not the notes that were typed', () => {
    // the defect: nine appointments, six completed, zero notes, and the screen said
    // «لا زيارات مسجلة» to a patient the doctor had seen six times
    const appointments = [
      appt('a1', 'COMPLETED', '2026-12-01T09:00:00Z'),
      appt('a2', 'COMPLETED', '2026-12-02T09:00:00Z'),
      appt('a3', 'COMPLETED', '2026-12-03T09:00:00Z'),
      appt('a4', 'COMPLETED', '2026-12-04T09:00:00Z'),
      appt('a5', 'COMPLETED', '2026-12-05T09:00:00Z'),
      appt('a6', 'COMPLETED', '2026-12-06T09:00:00Z'),
      appt('a7', 'SCHEDULED', '2026-12-20T09:00:00Z'),
      appt('a8', 'CANCELLED', '2026-12-21T09:00:00Z'),
      appt('a9', 'NO_SHOW', '2026-12-22T09:00:00Z'),
    ];
    const rows = clinicalVisits(appointments, []);
    expect(visitCount(rows)).toBe(6);
    expect(missingNotes(rows)).toBe(6);
    expect(rows.every(r => r.hasNote === false)).toBe(true);
    expect(rows[0].appointment?.id).toBe('a6'); // newest first
  });

  it('attaches the note to its visit instead of adding a second visit', () => {
    const rows = clinicalVisits(
      [appt('a1', 'COMPLETED', '2026-12-01T09:00:00Z'), appt('a2', 'COMPLETED', '2026-12-02T09:00:00Z')],
      [note('n1', 'a2', '2026-12-02T09:00:00Z')],
    );
    expect(visitCount(rows)).toBe(2);
    expect(missingNotes(rows)).toBe(1);
    expect(rows.find(r => r.appointment?.id === 'a2')?.note?.id).toBe('n1');
    expect(rows.find(r => r.appointment?.id === 'a1')?.hasNote).toBe(false);
  });

  it('keeps a walk-in note that belongs to no appointment', () => {
    const rows = clinicalVisits([], [note('n9', null, '2026-12-10T11:00:00Z')]);
    expect(visitCount(rows)).toBe(1);
    expect(missingNotes(rows)).toBe(0);
    expect(rows[0].appointment).toBeNull();
  });

  it('never drops a note whose appointment is not completed', () => {
    const rows = clinicalVisits(
      [appt('a1', 'SCHEDULED', '2026-12-20T09:00:00Z')],
      [note('n1', 'a1', '2026-12-19T09:00:00Z')],
    );
    expect(visitCount(rows)).toBe(1);
    expect(rows[0].note?.id).toBe('n1');
    expect(rows[0].appointment).toBeNull();
  });

  it('dates a visit by the visit, and a walk-in note by the note', () => {
    const rows = clinicalVisits(
      [appt('a1', 'COMPLETED', '2026-12-01T09:00:00Z')],
      [note('n2', null, '2026-12-05T11:00:00Z')],
    );
    expect(rows[0].key).toBe('n2');
    expect(rows[1].key).toBe('a1');
  });
});
