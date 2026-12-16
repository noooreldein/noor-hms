'use client';
/**
 * The unacknowledged critical list.
 *
 * It is here for whoever actually picks up the phone: the ordering doctor, the
 * lab manager, and the front desk. Each row says the patient, the test, the value
 * and how long it has been waiting, and the one action is the honest one —
 * «الدكتور اتصل الساعة كذا», with the time, not a tick box that claims someone
 * called when nobody did.
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/client';
import { Badge } from '@/components/ui/Badge';

interface Alert {
  id: string;
  resultId: string;
  patientName: string;
  testName: string;
  flag: string;
  valueText: string | null;
  doctorName: string | null;
  doctorPhone: string | null;
  patientPhone: string | null;
  waitingMinutes: number;
  overdue: boolean;
}

function hhmm(d = new Date()) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function CriticalPage() {
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState('');

  const load = useCallback(() => {
    api('/api/lab/alerts').then(res => setAlerts((res as any)?.alerts ?? listOf<Alert>(res))).catch(() => setAlerts([]));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function called(a: Alert) {
    const at = window.prompt('الدكتور اتصل الساعة كام؟', hhmm());
    if (at === null) return;
    setBusy(a.id);
    try {
      await api('/api/lab/alerts', { method: 'POST', body: { alertId: a.id, channel: 'PHONE', note: `الدكتور اتصل الساعة ${at}` } });
      setNote(`اتسجل إن الدكتور اتصل الساعة ${at}`);
      load();
    } catch (e: any) {
      setNote(e?.message ?? 'مش قادر أسجل');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold">القيم الحرجة</h1>
        <Link href="/dashboard/lab/worklist" className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">رجوع</Link>
      </div>
      {note && <div className="mb-3 rounded-xl bg-ok-fill px-3 py-2 text-xs font-bold text-ok-ink">{note}</div>}

      {alerts === null ? (
        <div className="text-sm text-soft">جاري التحميل...</div>
      ) : !alerts.length ? (
        <div className="rounded-2xl border border-line bg-surface py-10 text-center text-sm text-soft">
          مفيش قيم حرجة مفتوحة دلوقتي
        </div>
      ) : (
        <div className="space-y-2">
          {alerts.map(a => (
            <div key={a.id}
              className={`rounded-2xl border p-3 ${a.overdue ? 'border-bad-ink/30 bg-bad-fill' : 'border-line bg-surface'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-extrabold text-ink">{a.patientName}</div>
                  <div className="text-xs text-soft">
                    {a.testName} · <span dir="ltr" className="font-mono font-bold">{a.valueText ?? '—'}</span>
                  </div>
                  {/* The doctor is who gets called first, so their number comes first and
                      both numbers are dialable: a number you have to copy into a phone is
                      a number that gets dialled later. */}
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    {a.doctorPhone ? (
                      <a href={`tel:${a.doctorPhone.replace(/\s+/g, '')}`} dir="ltr"
                        className="font-bold text-primary-text underline">
                        د. {a.doctorName} · {a.doctorPhone}
                      </a>
                    ) : (
                      <span className="text-soft">{a.doctorName ? `د. ${a.doctorName} · مفيش رقم` : 'مفيش دكتور مسؤول'}</span>
                    )}
                    {a.patientPhone && (
                      <a href={`tel:${a.patientPhone.replace(/\s+/g, '')}`} dir="ltr"
                        className="text-soft underline">
                        المريض {a.patientPhone}
                      </a>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={a.overdue ? 'red' : 'amber'} shape="outline">
                    مستني {a.waitingMinutes} د
                  </Badge>
                  <button onClick={() => called(a)} disabled={busy === a.id}
                    className="rounded-xl bg-primary-600 px-3 py-2 text-xs font-extrabold text-primary-ink disabled:opacity-50">
                    {busy === a.id ? '...' : 'الدكتور اتصل'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
