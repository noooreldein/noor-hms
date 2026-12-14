'use client';
import { minutesToLabel, labelToMinutes } from '@/lib/time';
import { Ico } from '@/components/ui/Icon';

export interface HourRange { weekday: number; startMinute: number; endMinute: number }

// Arabic week: Saturday first. 0 = Sunday, matching the database.
export const ARABIC_WEEK: { weekday: number; label: string }[] = [
  { weekday: 6, label: 'السبت' },
  { weekday: 0, label: 'الأحد' },
  { weekday: 1, label: 'الاثنين' },
  { weekday: 2, label: 'الثلاثاء' },
  { weekday: 3, label: 'الأربعاء' },
  { weekday: 4, label: 'الخميس' },
  { weekday: 5, label: 'الجمعة' },
];

/**
 * Weekly working ranges. A day can hold several ranges (morning + evening),
 * and each range is wall-clock minutes in the clinic timezone.
 */
export function WorkingHoursEditor({
  ranges, onChange, disabled,
}: { ranges: HourRange[]; onChange: (ranges: HourRange[]) => void; disabled?: boolean }) {
  const set = (next: HourRange[]) => onChange(next);

  return (
    <div className="space-y-2">
      {ARABIC_WEEK.map(day => {
        const own = ranges.filter(r => r.weekday === day.weekday);
        return (
          <div key={day.weekday} className="rounded-lg border border-line p-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-ink">{day.label}</span>
              <button type="button" disabled={disabled} className="text-[11px] font-semibold text-ok-ink disabled:text-inverse-muted"
                onClick={() => set([...ranges, { weekday: day.weekday, startMinute: 9 * 60, endMinute: 14 * 60 }])}>
                + فترة
              </button>
            </div>
            {!own.length && <div className="mt-1 text-[11px] text-soft">مغلق</div>}
            {own.map((r, i) => {
              const at = ranges.indexOf(r);
              return (
                <div key={`${day.weekday}-${i}`} className="mt-1 flex items-center gap-2">
                  <input className="inp !py-1 !text-xs" type="time" value={minutesToLabel(r.startMinute)} disabled={disabled}
                    onChange={e => {
                      const m = labelToMinutes(e.target.value);
                      if (m == null) return;
                      const next = [...ranges];
                      next[at] = { ...r, startMinute: m };
                      set(next);
                    }} />
                  <span className="text-xs text-soft">إلى</span>
                  <input className="inp !py-1 !text-xs" type="time" value={minutesToLabel(r.endMinute)} disabled={disabled}
                    onChange={e => {
                      const m = labelToMinutes(e.target.value);
                      if (m == null) return;
                      const next = [...ranges];
                      next[at] = { ...r, endMinute: m };
                      set(next);
                    }} />
                  <button type="button" disabled={disabled} className="text-xs text-soft hover:text-bad-ink disabled:text-inverse-muted"
                    onClick={() => set(ranges.filter(x => x !== r))}><Ico name="close" className="h-4 w-4" /></button>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
