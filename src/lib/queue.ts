/**
 * Live queue, ordered by actual attendance.
 *
 * A booked appointment holds no position until the patient checks in: the queue
 * is "who is physically here", ordered by check-in time, walk-ins included.
 * Someone who books and never shows up therefore never blocks anyone.
 *
 * The desk can change the order — an emergency, an elderly patient, someone who
 * stepped out. That is `queueRank`: when anyone has been moved, the moved
 * patients hold explicit ranks and a new arrival lands behind them in arrival
 * order. The order is one function, so the reception screen and the patient's
 * own "your position" read the same answer.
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
  /** The desk's manual place; null when nobody has moved this patient. */
  queueRank?: number | null;
  queueMovedBy?: string | null;
  queueMoveReason?: string | null;
  queueMovedAt?: Date | null;
}

export interface QueueEntry {
  appointmentId: string;
  patientId: string;
  patientName: string;
  position: number;
  checkedInAt: string;
  isWalkIn: boolean;
  scheduledFor: string;
  /** True when the desk moved this patient rather than them arriving in turn. */
  moved: boolean;
  movedBy?: string | null;
  moveReason?: string | null;
  movedAt?: string | null;
}

/** Only waiting patients: scheduled and checked in, in arrival order. */
export function buildQueue(candidates: QueueCandidate[]): QueueEntry[] {
  return candidates
    .filter(c => c.status === 'SCHEDULED' && c.checkedInAt)
    .sort((a, b) => {
      const ra = a.queueRank ?? null;
      const rb = b.queueRank ?? null;
      if (ra !== null || rb !== null) {
        if (ra === null) return 1;
        if (rb === null) return -1;
        if (ra !== rb) return ra - rb;
      }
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
      // moved means the desk moved them, not merely that the queue has ranks:
      // once anyone is moved the whole list is ranked, and the other rows must
      // not each claim they were moved too
      moved: c.queueMovedBy != null || c.queueMoveReason != null,
      movedBy: c.queueMovedBy ?? null,
      moveReason: c.queueMoveReason ?? null,
      movedAt: c.queueMovedAt ? c.queueMovedAt.toISOString() : null,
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
