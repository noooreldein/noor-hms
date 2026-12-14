/**
 * How long a patient has been waiting, and how late their visit is against the time it was booked
 * for. Both are read from timestamps that already exist; nothing here is a stored duration.
 *
 * The booked time is Appointment.date. The arrival is Appointment.checkedInAt. The moment the
 * visit was seen has no column of its own — the desk marks the visit «تم», and that transition is
 * an AuditLog row (entity Appointment, action UPDATE, after.status COMPLETED) written by the same
 * request that changed the status. So "seen at" is derived from the audit trail rather than
 * stored a second time: a stored duration is a number that can disagree with the two timestamps
 * it came from, and a column that has to be written by every path that completes a visit is a
 * column that will be missing on the one path nobody remembered.
 *
 * Lateness is measured against the booked slot, not against the previous patient: a clinic with
 * one doctor running behind is late for everyone, and a number that hides that is not a number
 * the desk can act on.
 */

export interface WaitingInput {
  /** The slot the patient was booked for. */
  scheduledFor: Date | string;
  /** When the patient physically arrived, if they have. */
  checkedInAt?: Date | string | null;
  /** When the visit was seen, derived from the status transition. Null while still waiting. */
  seenAt?: Date | string | null;
  now?: Date;
}

export interface Waiting {
  /** Minutes spent in the building so far, or for a finished visit, in total. Null if not here. */
  inRoomMinutes: number | null;
  /** Minutes past the booked slot. Null when not late (or not yet due). */
  lateMinutes: number | null;
}

const toDate = (value: Date | string | null | undefined): Date | null => {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

const minutesBetween = (from: Date, to: Date): number => Math.max(0, Math.floor((to.getTime() - from.getTime()) / 60000));

export function waitingOf(input: WaitingInput): Waiting {
  const scheduled = toDate(input.scheduledFor);
  const arrived = toDate(input.checkedInAt);
  const seen = toDate(input.seenAt);
  const until = seen ?? input.now ?? new Date();

  return {
    // a patient who has not arrived has not been kept waiting by the clinic
    inRoomMinutes: arrived ? minutesBetween(arrived, until) : null,
    // on time is not late: a visit that starts inside its slot reports nothing
    lateMinutes: scheduled && until.getTime() > scheduled.getTime() ? minutesBetween(scheduled, until) : null,
  };
}

/** The line the desk reads: «متأخر 12 د» beats «منتظر 40 د» because lateness is the decision. */
export function waitingLabel(waiting: Waiting): string | null {
  if (waiting.lateMinutes !== null && waiting.lateMinutes >= 5) return `متأخر ${waiting.lateMinutes} د`;
  if (waiting.inRoomMinutes !== null && waiting.inRoomMinutes >= 1) return `منتظر ${waiting.inRoomMinutes} د`;
  return null;
}
