'use client';
/**
 * The authorisation queue.
 *
 * A result that carries a value and no signature is not finished work: it cannot be
 * released, and a patient is waiting on it. This screen is that queue, oldest first,
 * with the policy the lab is running printed at the top — because whether the person
 * who ran the test may sign it themselves is the lab's decision, and they should be
 * able to read it without asking anyone.
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';
import { Badge } from '@/components/ui/Badge';
import { PersonName } from '@/components/PersonName';

interface Row {
  id: string;
  patientName: string;
  testName: string;
  section: string;
  priority: string;
  value: string | null;
  unit: string | null;
  enteredByName: string | null;
  rangeLow: number | null;
  rangeHigh: number | null;
  enteredAt: string | null;
  waitingMinutes: number | null;
  isMine: boolean;
}

const POLICY_TEXT: Record<string, string> = {
  SELF: 'السياسة الحالية: من ينفّذ التحليل يعتمده بنفسه',
  SECOND_PERSON: 'السياسة الحالية: يلزم اعتماد شخص آخر للنتيجة',
};

export default function AuthorisePage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [policy, setPolicy] = useState<string>('');
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState('');

  const load = useCallback(() => {
    api('/api/lab/results?status=ENTERED')
      .then((res: any) => { setRows(res?.results ?? []); setPolicy(res?.policy ?? ''); })
      .catch(() => setRows([]));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function authorise(row: Row) {
    setBusy(row.id);
    setNote('');
    try {
      await api(`/api/lab/results/${row.id}/authorise`, { method: 'POST' });
      load();
    } catch (e: any) {
      setNote(e?.message ?? 'تعذر الاعتماد');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold">نتائج بانتظار الاعتماد</h1>
        <Link href="/dashboard/lab/worklist" className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">رجوع</Link>
      </div>

      {policy && (
        <div className="mb-3 rounded-xl bg-canvas px-3 py-2 text-xs font-bold text-soft">
          {POLICY_TEXT[policy] ?? policy}
        </div>
      )}
      {note && <div className="mb-3 rounded-xl bg-bad-fill px-3 py-2 text-xs font-bold text-bad-ink">{note}</div>}

      {rows === null ? (
        <div className="text-sm text-soft">جاري التحميل...</div>
      ) : !rows.length ? (
        <div className="rounded-2xl border border-line bg-surface py-10 text-center text-sm text-soft">
          لا توجد نتائج في انتظار الاعتماد
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map(r => (
            <div key={r.id} className="rounded-2xl border border-line bg-surface p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-extrabold text-ink"><PersonName name={r.patientName} /></div>
                  <div className="text-xs text-soft">
                    {r.testName} · <span dir="ltr" className="font-mono font-bold text-ink">{[r.value ?? '—', r.unit ?? ''].filter(Boolean).join(' ')}</span>
                    {/* the range is a labelled thing, not a bracket beside a number: a parenthesised
                        range next to a value is exactly what bidi reorders, and «المدى» also says
                        what the two numbers are for */}
                    {r.rangeLow != null && r.rangeHigh != null && (
                      <span className="text-soft"> · المدى <span dir="ltr" className="font-mono">{r.rangeLow} – {r.rangeHigh}</span></span>
                    )}
                  </div>
                  <div className="text-[11px] text-soft">
                    كتبها: {r.enteredByName ?? '—'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {r.waitingMinutes != null && <Badge tone="gray" shape="text">بانتظار {r.waitingMinutes} د</Badge>}
                  <button onClick={() => authorise(r)} disabled={busy === r.id}
                    className="rounded-xl bg-primary-600 px-3 py-2 text-xs font-extrabold text-primary-ink disabled:opacity-50">
                    {busy === r.id ? '...' : 'اعتمد'}
                  </button>
                </div>
              </div>
              {r.isMine && policy === 'SECOND_PERSON' && (
                <div className="mt-1 text-[11px] text-soft">هذه النتيجة من إدخالك — تشترط السياسة شخصاً آخر</div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
