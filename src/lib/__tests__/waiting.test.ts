import { describe, expect, it } from 'vitest';
import { waitingLabel, waitingOf } from '../waiting';

const at = (iso: string) => new Date(iso);

describe('waitingOf', () => {
  it('counts minutes past the booked slot while the patient is still waiting', () => {
    const w = waitingOf({
      scheduledFor: at('2026-12-14T12:00:00Z'),
      checkedInAt: at('2026-12-14T11:50:00Z'),
      now: at('2026-12-14T12:25:00Z'),
    });
    expect(w).toEqual({ inRoomMinutes: 35, lateMinutes: 25 });
  });

  it('is not late before the slot arrives', () => {
    const w = waitingOf({
      scheduledFor: at('2026-12-14T12:00:00Z'),
      checkedInAt: at('2026-12-14T11:50:00Z'),
      now: at('2026-12-14T11:58:00Z'),
    });
    expect(w.lateMinutes).toBeNull();
    expect(w.inRoomMinutes).toBe(8);
  });

  it('freezes at the moment the visit was seen, not at now', () => {
    const w = waitingOf({
      scheduledFor: at('2026-12-14T12:00:00Z'),
      checkedInAt: at('2026-12-14T11:50:00Z'),
      seenAt: at('2026-12-14T12:20:00Z'),
      now: at('2026-12-14T15:00:00Z'),
    });
    expect(w).toEqual({ inRoomMinutes: 30, lateMinutes: 20 });
  });

  it('reports no room time for a patient who has not arrived', () => {
    const w = waitingOf({ scheduledFor: at('2026-12-14T12:00:00Z'), now: at('2026-12-14T12:30:00Z') });
    expect(w.inRoomMinutes).toBeNull();
    expect(w.lateMinutes).toBe(30);
  });

  it('reads the decision, not the smaller number', () => {
    expect(waitingLabel({ inRoomMinutes: 40, lateMinutes: 12 })).toBe('متأخر 12 د');
    expect(waitingLabel({ inRoomMinutes: 40, lateMinutes: null })).toBe('منتظر 40 د');
    expect(waitingLabel({ inRoomMinutes: 0, lateMinutes: null })).toBeNull();
  });
});
