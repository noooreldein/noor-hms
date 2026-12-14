'use client';
import { useCallback, useEffect, useState } from 'react';
import { Ico } from '@/components/ui/Icon';
import { api } from '@/lib/client';
import { addDaysToDateKey } from '@/lib/time';
import { useToast } from '@/components/ui/Toast';
import { DateField } from '@/components/ui/DateField';

interface SlotOption {
  start: string;
  end: string;
  label: string;
}

/**
 * Picks a real bookable slot: the day's available times come from the server,
 * so the user can never type a time the doctor does not work.
 */
export function SlotPicker({
  doctorId, serviceId, value, onChange, label = 'الموعد',
}: {
  doctorId: string;
  serviceId?: string | null;
  value: string | null;
  onChange: (iso: string | null) => void;
  label?: string;
}) {
  const [date, setDate] = useState('');
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [timezone, setTimezone] = useState('');
  const [dayOff, setDayOff] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  const fetchDay = useCallback((dateKey?: string) => {
    const qs = new URLSearchParams({
      ...(dateKey ? { date: dateKey } : {}),
      ...(serviceId ? { serviceId } : {}),
    });
    return api<any>(`/api/public/doctors/${doctorId}/slots?${qs}`);
  }, [doctorId, serviceId]);

  const load = useCallback(async (dateKey?: string, keepValue?: string | null) => {
    if (!doctorId) return;
    setLoading(true);
    try {
      let res = await fetchDay(dateKey);
      // opening late in the day (or on a day off) should not look like "no appointments ever":
      // walk forward to the next day that has something to offer
      if (!dateKey && res.configured !== false && (res.slots ?? []).length === 0) {
        for (let i = 1; i <= 14; i++) {
          const probe = await fetchDay(addDaysToDateKey(res.date, i));
          if ((probe.slots ?? []).length > 0) { res = probe; break; }
        }
      }
      setDate(res.date);
      setSlots(res.slots ?? []);
      setTimezone(res.timezone ?? '');
      setDayOff(!!res.dayOff);
      setConfigured(res.configured !== false);
      const still = (res.slots ?? []).some((s: SlotOption) => s.start === (keepValue ?? null));
      if (!still) onChange(null);
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setLoading(false); }
  }, [doctorId, serviceId]);

  useEffect(() => { setSlots([]); setDate(''); onChange(null); load(); }, [doctorId, serviceId]);

  return (
    <div>
      <label className="field-label">{label}</label>
      <div className="flex items-center gap-2">
        <button type="button" className="btn btn-outline btn-sm" onClick={() => load(addDaysToDateKey(date, -1), value)} disabled={!date}><Ico name="chevronRight" className="h-4 w-4" /></button>
        <DateField value={date} onChange={iso => load(iso, value)} />
        <button type="button" className="btn btn-outline btn-sm" onClick={() => load(addDaysToDateKey(date, 1), value)} disabled={!date}><Ico name="chevronLeft" className="h-4 w-4" /></button>
      </div>

      {loading && <div className="mt-2 text-xs text-soft">جاري تحميل المواعيد المتاحة...</div>}

      {!loading && !slots.length && (
        <div className="mt-2 rounded-lg bg-canvas px-3 py-2 text-xs text-soft">
          {!configured
            ? 'لم تُضبط مواعيد العمل بعد — تواصل مع العيادة'
            : dayOff
              ? 'الطبيب غير متاح في هذا اليوم — جرّب يوماً آخر'
              : 'لا توجد مواعيد متاحة في هذا اليوم — جرّب يوماً آخر'}
        </div>
      )}

      {!!slots.length && (
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {slots.map(s => (
            <button key={s.start} type="button" onClick={() => onChange(s.start)}
              className={`rounded-lg border px-2 py-1.5 text-xs font-semibold tabular-nums transition ${value === s.start
                ? 'border-ok bg-ok text-primary-ink'
                : 'border-line bg-surface text-ink hover:border-ok'}`}>
              {s.label}
            </button>
          ))}
        </div>
      )}

      {timezone && <div className="mt-1.5 text-[10px] text-soft">بتوقيت العيادة ({timezone})</div>}
    </div>
  );
}
