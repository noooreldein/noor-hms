import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ClinicalVisitsPanel } from '@/components/ClinicalVisitsPanel';
import { clinicalVisits, missingNotes, type ClinicalAppointment, type ClinicalNote } from '../clinical-visits';

/**
 * The patient file, rendered and read the way a person reads it: the header's number
 * against the rows under it, and both against the rule in clinical-visits.ts.
 *
 * This is the class of defect it exists for. Three numbers on that screen each looked
 * derived and one counted something else: the header counted notes («0 زيارة») while the
 * panel above counted appointments («9 زيارة»). A test of the rule would have passed
 * while the screen lied, so this test renders the screen.
 */

const appt = (id: string, status: string, date: string, doctor = 'د. هدى'): ClinicalAppointment =>
  ({ id, status, date, doctor: { name: doctor, specialty: 'باطنة' } });
const note = (id: string, appointmentId: string | null, noteDate: string): ClinicalNote =>
  ({ id, appointmentId, noteDate, createdAt: noteDate, doctor: { name: 'د. هدى', specialty: 'باطنة' } });

const render = (appointments: ClinicalAppointment[], notes: ClinicalNote[]) =>
  renderToStaticMarkup(createElement(ClinicalVisitsPanel, {
    appointments, notes, onRecord: () => {}, onCopy: () => {},
  }));

const badgeCount = (html: string): number | null => {
  const m = html.match(/class="badge[^"]*">\s*([٠-٩0-9]+)\s*زيارة/);
  return m ? Number(m[1].replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))) : null;
};
const rowCount = (html: string) => (html.match(/data-visit-row=/g) ?? []).length;
const rowsWithNote = (html: string) => (html.match(/data-visit-note="1"/g) ?? []).length;
const rowsWithoutNote = (html: string) => (html.match(/data-visit-note="0"/g) ?? []).length;
const banner = (html: string): [number, number] | null => {
  const m = html.match(/([0-9]+) من ([0-9]+) زيارة ملاحظتها لسه مش مسجلة/);
  return m ? [Number(m[1]), Number(m[2])] : null;
};

const nine = [
  appt('a1', 'COMPLETED', '2026-12-01T09:00:00Z'),
  appt('a2', 'COMPLETED', '2026-12-02T09:00:00Z'),
  appt('a3', 'COMPLETED', '2026-12-03T09:00:00Z'),
  appt('a4', 'COMPLETED', '2026-12-04T09:00:00Z'),
  appt('a5', 'COMPLETED', '2026-12-05T09:00:00Z'),
  appt('a6', 'COMPLETED', '2026-12-06T09:00:00Z'),
  appt('a7', 'COMPLETED', '2026-12-07T09:00:00Z'),
  appt('a8', 'COMPLETED', '2026-12-08T09:00:00Z'),
  appt('a9', 'COMPLETED', '2026-12-09T09:00:00Z'),
  appt('s1', 'SCHEDULED', '2026-12-20T09:00:00Z'),
];

describe('the patient file panel, read as a screen', () => {
  it('never says «0 زيارة» for a patient who was seen nine times', () => {
    const html = render(nine, []);
    expect(badgeCount(html)).toBe(9);
    expect(rowCount(html)).toBe(9);
    expect(rowsWithNote(html)).toBe(0);
    expect(html).not.toMatch(/>\s*0\s*زيارة/);
    expect(html).not.toContain('لا زيارات تمت لهذا المريض بعد');
  });

  it('header, rows and banner agree with each other and with the rule', () => {
    // the demo patient's real shape: 9 completed appointments, 2 notes on them,
    // and one note that belongs to no appointment (a walk-in the clinic saw anyway)
    const notes = [note('n1', 'a8', '2026-12-08T09:00:00Z'), note('n2', 'a9', '2026-12-09T09:00:00Z'), note('w1', null, '2026-11-30T09:00:00Z')];
    const html = render(nine, notes);
    const rule = clinicalVisits(nine, notes);

    expect(badgeCount(html)).toBe(rule.length);
    expect(rowCount(html)).toBe(rule.length);
    expect(rowsWithNote(html) + rowsWithoutNote(html)).toBe(rowCount(html));
    expect(banner(html)).toEqual([missingNotes(rule), rule.length]);
    expect(missingNotes(rule)).toBe(rowsWithoutNote(html));
    expect(badgeCount(html)).toBe(10);
  });

  it('counts the note-free visits as rows, not just in a number', () => {
    const html = render(nine, [note('n1', 'a9', '2026-12-09T09:00:00Z')]);
    expect(rowsWithoutNote(html)).toBe(8);
    expect((html.match(/سجّل ملاحظة الزيارة/g) ?? []).length).toBe(8);
  });

  it('says nothing at all when every visit has its note', () => {
    const all = nine.filter(a => a.status === 'COMPLETED').map((a, i) => note(`n${i}`, a.id, '2026-12-01T09:00:00Z'));
    const html = render(nine, all);
    expect(banner(html)).toBeNull();
    expect(badgeCount(html)).toBe(9);
  });
});
