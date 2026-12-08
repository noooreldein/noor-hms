/**
 * Live queue, ordered by actual attendance.
 *
 * A booked appointment holds no position until the patient checks in: the queue
 * is "who is physically here", ordered by check-in time, walk-ins included.
 * Someone who books and never shows up therefore never blocks anyone.
 */

export interface QueueCandidate {
  id: string;
  patientId: string;
  patientName: string;
  doctorId: string;
  date: Date;
  status: string;
  checkedInAt: Date | null;
  isWalkIn: boolean;
}

export interface QueueEntry {
  appointmentId: string;
  patientId: string;
  patientName: string;
  position: number;
  checkedInAt: string;
  isWalkIn: boolean;
  scheduledFor: string;
}

/** Only waiting patients: scheduled and checked in, in arrival order. */
export function buildQueue(candidates: QueueCandidate[]): QueueEntry[] {
  return candidates
    .filter(c => c.status === 'SCHEDULED' && c.checkedInAt)
    .sort((a, b) => {
      const delta = a.checkedInAt!.getTime() - b.checkedInAt!.getTime();
      if (delta !== 0) return delta;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    })
    .map((c, index) => ({
      appointmentId: c.id,
      patientId: c.patientId,
      patientName: c.patientName,
      position: index + 1,
      checkedInAt: c.checkedInAt!.toISOString(),
      isWalkIn: c.isWalkIn,
      scheduledFor: c.date.toISOString(),
    }));
}

/** Where a given appointment stands, or null when the patient has not arrived. */
export function queuePositionOf(queue: QueueEntry[], appointmentId: string): number | null {
  const entry = queue.find(q => q.appointmentId === appointmentId);
  return entry ? entry.position : null;
}

/** Waiting count ahead of a given appointment (0 = it is next). */
export function patientsAhead(queue: QueueEntry[], appointmentId: string): number | null {
  const position = queuePositionOf(queue, appointmentId);
  return position === null ? null : position - 1;
}
