/**
 * The clinical record of a patient, derived from the appointments that happened.
 *
 * A visit is an appointment the clinic marked COMPLETED. The note is an attribute of
 * that visit, never the thing that makes it one: a patient seen nine times with nothing
 * typed has nine visits and nine missing notes. Counting notes instead told a doctor
 * that a patient he had seen nine times had never been in.
 *
 * A note that belongs to no completed appointment still shows (a walk-in, or a note
 * attached to an appointment somebody later un-completed): it is a record that exists,
 * so it is never dropped.
 */

export type ClinicalDoctor = { name: string; specialty?: string | null } | null | undefined;

export type ClinicalNote = {
  id: string;
  appointmentId?: string | null;
  noteDate?: string | Date | null;
  createdAt?: string | Date | null;
  doctor?: ClinicalDoctor;
  [key: string]: unknown;
};

export type ClinicalAppointment = {
  id: string;
  status: string;
  date: string | Date;
  doctor?: ClinicalDoctor;
  [key: string]: unknown;
};

export type ClinicalVisit = {
  /** stable react key: the appointment when there is one, else the note */
  key: string;
  appointment: ClinicalAppointment | null;
  note: ClinicalNote | null;
  doctor: ClinicalDoctor;
  /** the visit's own moment, or the note's when it belongs to no visit */
  at: string | Date | null;
  hasNote: boolean;
};

const ms = (value: string | Date | null | undefined): number => {
  if (!value) return 0;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
};

export function clinicalVisits(
  appointments: ClinicalAppointment[] | null | undefined,
  notes: ClinicalNote[] | null | undefined,
): ClinicalVisit[] {
  const happened = (appointments ?? []).filter(a => a.status === 'COMPLETED');

  // one note per appointment is the schema's own rule; keep the first if it ever breaks
  const byAppointment = new Map<string, ClinicalNote>();
  for (const note of notes ?? []) {
    if (note.appointmentId && !byAppointment.has(note.appointmentId)) {
      byAppointment.set(note.appointmentId, note);
    }
  }

  const consumed = new Set(happened.filter(a => byAppointment.has(a.id)).map(a => a.id));
  const orphanNotes = (notes ?? []).filter(n => !(n.appointmentId && consumed.has(n.appointmentId)));

  const rows: ClinicalVisit[] = [
    ...happened.map(a => {
      const note = byAppointment.get(a.id) ?? null;
      return {
        key: a.id,
        appointment: a,
        note,
        doctor: note?.doctor ?? a.doctor ?? null,
        at: a.date,
        hasNote: note !== null,
      };
    }),
    ...orphanNotes.map(n => ({
      key: n.id,
      appointment: null,
      note: n,
      doctor: n.doctor ?? null,
      at: n.noteDate ?? n.createdAt ?? null,
      hasNote: true,
    })),
  ];

  return rows.sort((x, y) => ms(y.at) - ms(x.at));
}

/** How many visits the patient actually had, notes or not. */
export const visitCount = (rows: ClinicalVisit[]): number => rows.length;

/** How many of those are still waiting for their note. */
export const missingNotes = (rows: ClinicalVisit[]): number => rows.filter(r => !r.hasNote).length;
