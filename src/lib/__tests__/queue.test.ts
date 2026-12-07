import { describe, expect, it } from 'vitest';
import { buildQueue, patientsAhead, queuePositionOf, type QueueCandidate } from '../queue';

const at = (h: number, m = 0) => new Date(`2026-12-07T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00Z`);

const candidate = (over: Partial<QueueCandidate> & { id: string }): QueueCandidate => ({
  patientId: `p-${over.id}`,
  patientName: `مريض ${over.id}`,
  doctorId: 'doc1',
  date: at(10),
  status: 'SCHEDULED',
  checkedInAt: null,
  isWalkIn: false,
  ...over,
});

describe('live queue', () => {
  it('orders by actual arrival, not by booked time', () => {
    const queue = buildQueue([
      candidate({ id: 'late-booking-early-arrival', date: at(12), checkedInAt: at(9, 5) }),
      candidate({ id: 'early-booking-late-arrival', date: at(9), checkedInAt: at(9, 40) }),
    ]);
    expect(queue.map(q => q.appointmentId)).toEqual(['late-booking-early-arrival', 'early-booking-late-arrival']);
    expect(queue.map(q => q.position)).toEqual([1, 2]);
  });

  it('does not give a place to someone who booked but never arrived', () => {
    const queue = buildQueue([
      candidate({ id: 'no-show', date: at(9) }),
      candidate({ id: 'here', date: at(11), checkedInAt: at(9, 10) }),
    ]);
    expect(queue).toHaveLength(1);
    expect(queue[0].appointmentId).toBe('here');
    expect(queuePositionOf(queue, 'no-show')).toBeNull();
    expect(patientsAhead(queue, 'no-show')).toBeNull();
  });

  it('includes walk-ins from the moment they are registered', () => {
    const queue = buildQueue([
      candidate({ id: 'booked', date: at(9), checkedInAt: at(9, 2) }),
      candidate({ id: 'walkin', date: at(9, 30), checkedInAt: at(9, 20), isWalkIn: true }),
    ]);
    expect(queue.map(q => q.appointmentId)).toEqual(['booked', 'walkin']);
    expect(queue[1].isWalkIn).toBe(true);
  });

  it('leaves finished, cancelled and absent visits out', () => {
    const queue = buildQueue([
      candidate({ id: 'done', status: 'COMPLETED', checkedInAt: at(9) }),
      candidate({ id: 'cancelled', status: 'CANCELLED', checkedInAt: at(9, 1) }),
      candidate({ id: 'noshow', status: 'NO_SHOW', checkedInAt: at(9, 2) }),
      candidate({ id: 'waiting', checkedInAt: at(9, 3) }),
    ]);
    expect(queue.map(q => q.appointmentId)).toEqual(['waiting']);
  });

  it('keeps a stable order when two patients check in in the same instant', () => {
    const queue = buildQueue([
      candidate({ id: 'b', checkedInAt: at(9) }),
      candidate({ id: 'a', checkedInAt: at(9) }),
    ]);
    expect(queue.map(q => q.appointmentId)).toEqual(['a', 'b']);
  });

  it('reports how many are ahead', () => {
    const queue = buildQueue([
      candidate({ id: 'a', checkedInAt: at(9) }),
      candidate({ id: 'b', checkedInAt: at(9, 5) }),
      candidate({ id: 'c', checkedInAt: at(9, 9) }),
    ]);
    expect(patientsAhead(queue, 'a')).toBe(0);
    expect(patientsAhead(queue, 'c')).toBe(2);
  });
});
