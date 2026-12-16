'use client';
/**
 * One sample, one column of values.
 *
 * The technician scans a barcode on the worklist and lands here. From then on the
 * whole screen is the keyboard: the first field has focus, Enter or the down
 * arrow saves the line and moves to the next, the up arrow goes back, and the
 * flag for each value appears beside it as soon as it is saved. A panic value
 * does not wait for the technician to notice it: it turns the row red and puts a
 * banner at the top of the screen that stays until somebody deals with it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@/lib/client';
import { Badge } from '@/components/ui/Badge';

const PANIC = ['CRITICAL_LOW', 'CRITICAL_HIGH'];
const FLAG_LABEL: Record<string, string> = {
  NORMAL: 'طبيعي', LOW: 'منخفض', HIGH: 'مرتفع',
  CRITICAL_LOW: 'منخفض بشكل خطير', CRITICAL_HIGH: 'مرتفع بشكل خطير', ABNORMAL: 'غير طبيعي',
};

interface Line {
  orderLineId: string;
  test: { id: string; nameAr: string; section: string; specimenType: string; turnaroundHours: number | null };
  status: string;
  result: null | {
    id: string; status: string; valueNumeric: number | null; valueText: string | null;
    unit: string | null; flag: string | null; rangeLow: number | null; rangeHigh: number | null;
  };
}

export default function EntryPage() {
  const { barcode } = useParams<{ barcode: string }>();
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [missing, setMissing] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, { flag: string | null; resultId: string; status: string }>>({});
  const [panic, setPanic] = useState<{ testName: string; value: string; resultId: string }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});
  const order: string[] = [];

  useEffect(() => {
    api(`/api/lab/scan?barcode=${encodeURIComponent(String(barcode))}`)
      .then(d => {
        setData(d);
        const v: Record<string, string> = {};
        const s: Record<string, { flag: string | null; resultId: string; status: string }> = {};
        for (const line of d.lines as Line[]) {
          if (line.result) {
            v[line.orderLineId] = line.result.valueNumeric != null ? String(line.result.valueNumeric) : (line.result.valueText ?? '');
            s[line.orderLineId] = { flag: line.result.flag, resultId: line.result.id, status: line.result.status };
          }
        }
        setValues(v);
        setSaved(s);
        // a value that was already critical when the sample was opened belongs on the
        // screen the moment it opens, not only after somebody types it again
        setPanic((d.lines as Line[])
          .filter(l => l.result && l.result.flag && PANIC.includes(l.result.flag))
          .map(l => ({
            testName: l.test.nameAr,
            value: `${l.result!.valueNumeric ?? l.result!.valueText ?? ''} ${l.result!.unit ?? ''}`.trim(),
            resultId: l.result!.id,
          })));
        const first = (d.lines as Line[]).find(l => !l.result || l.result.status === 'DRAFT');
        requestAnimationFrame(() => {
          if (first) inputs.current[first.orderLineId]?.focus();
        });
      })
      .catch(() => setMissing(true));
  }, [barcode]);

  const save = useCallback(async (line: Line) => {
    const raw = (values[line.orderLineId] ?? '').trim();
    if (raw === '') return;
    const numeric = Number(raw.replace(',', '.'));
    setBusy(line.orderLineId);
    try {
      const res = await api<{ result: any; flag: string | null }>('/api/lab/results', {
        method: 'POST',
        body: {
          orderLineId: line.orderLineId,
          valueNumeric: Number.isFinite(numeric) ? numeric : null,
          valueText: Number.isFinite(numeric) ? null : raw,
        },
      });
      setSaved(s => ({ ...s, [line.orderLineId]: { flag: res.flag, resultId: res.result.id, status: res.result.status } }));
      if (res.flag && PANIC.includes(res.flag)) {
        setPanic(p => p.some(x => x.resultId === res.result.id)
          ? p
          : [...p, { testName: line.test.nameAr, value: `${raw} ${res.result.unit ?? ''}`.trim(), resultId: res.result.id }]);
      }
      setNote('');
    } catch (e: any) {
      setNote(e?.message ?? 'مش قادر أحفظ');
    } finally {
      setBusy(null);
    }
  }, [values]);

  function focusNext(id: string, dir: 1 | -1) {
    const idx = order.indexOf(id);
    const next = order[idx + dir];
    if (next) inputs.current[next]?.focus();
  }

  if (missing) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-6">
        <div className="text-sm font-bold text-bad-ink">مفيش عينة بالباركود {String(barcode)}</div>
        <Link href="/dashboard/lab/worklist" className="mt-3 inline-block text-sm text-primary-text underline">
          رجوع لشغل المعمل
        </Link>
      </div>
    );
  }
  if (!data) return <div className="text-sm text-soft">جاري التحميل...</div>;

  const lines: Line[] = data.lines;
  order.push(...lines.map(l => l.orderLineId));

  return (
    <div>
      {/* The panic banner sits above everything and does not scroll away. */}
      {panic.length > 0 && (
        <div className="sticky top-0 z-20 mb-4 rounded-2xl border border-bad-ink/30 bg-bad-fill p-4 text-bad-ink">
          <div className="text-sm font-extrabold">قيمة حرجة — لازم الدكتور يتصل بالمريض دلوقتي</div>
          <ul className="mt-1.5 space-y-1 text-sm">
            {panic.map(p => (
              <li key={p.resultId} className="font-bold">
                {p.testName}: <span dir="ltr" className="font-mono">{p.value}</span>
              </li>
            ))}
          </ul>
          <Link href="/dashboard/lab/critical" className="mt-2 inline-block text-xs font-extrabold underline">
            افتح قايمة القيم الحرجة وسجّل إن الدكتور اتصل ←
          </Link>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold">{data.patient?.name}</h1>
          <div className="mt-0.5 text-xs text-soft">
            <span dir="ltr" className="font-mono">{data.specimen.barcode}</span>
            {' · '}{data.specimen.type}{' · '}
            {data.order.priority === 'STAT' ? 'عاجل جداً' : data.order.priority === 'URGENT' ? 'عاجل' : 'عادي'}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/dashboard/lab/report/${data.order.id}`}
            className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-ink">
            التقرير
          </Link>
          <Link href="/dashboard/lab/worklist" className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">
            رجوع
          </Link>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        {lines.map((line, i) => {
          const st = saved[line.orderLineId];
          const isPanic = st?.flag ? PANIC.includes(st.flag) : false;
          return (
            <div key={line.orderLineId}
              className={`grid grid-cols-1 items-center gap-2 border-t border-line px-3 py-2.5 sm:grid-cols-[1fr_auto_auto] ${i === 0 ? 'border-t-0' : ''} ${isPanic ? 'bg-bad-fill/60' : ''}`}>
              <div>
                <div className="text-sm font-bold text-ink">{line.test.nameAr}</div>
                <div className="text-xs text-soft">
                  {line.result?.rangeLow != null && line.result?.rangeHigh != null
                    ? <>المدى {line.result.rangeLow} – {line.result.rangeHigh} {line.result.unit ?? ''}</>
                    : <>مفيش مدى مسجّل {line.result?.unit ?? ''}</>}
                  {st?.status === 'AUTHORISED' && ' · معتمدة'}
                  {st?.status === 'RELEASED' && ' · اترفعت للمريض'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={el => { inputs.current[line.orderLineId] = el; }}
                  value={values[line.orderLineId] ?? ''}
                  inputMode="decimal"
                  dir="ltr"
                  aria-label={line.test.nameAr}
                  onChange={e => setValues(v => ({ ...v, [line.orderLineId]: e.target.value }))}
                  onBlur={() => { if (!st) save(line); }}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === 'ArrowDown') {
                      e.preventDefault();
                      save(line).then(() => focusNext(line.orderLineId, 1));
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      focusNext(line.orderLineId, -1);
                    }
                  }}
                  placeholder="—"
                  className={`w-full rounded-xl border bg-canvas px-3 py-2 text-center font-mono text-base text-ink focus:outline-none sm:w-32 ${isPanic ? 'border-bad-ink font-extrabold' : 'border-line focus:border-primary-600'}`}
                />
                <div className="w-24 shrink-0 text-xs">
                  {busy === line.orderLineId ? <span className="text-soft">بيتحفظ...</span>
                    : st?.flag ? <Badge tone={isPanic ? 'red' : st.flag === 'NORMAL' ? 'green' : 'amber'} shape={isPanic ? 'pill' : 'outline'}>{FLAG_LABEL[st.flag] ?? st.flag}</Badge>
                      : null}
                </div>
              </div>
              <div className="text-xs text-soft sm:text-left" />
            </div>
          );
        })}
        {!lines.length && <div className="py-8 text-center text-sm text-soft">مفيش تحاليل على العينة دي</div>}
      </div>

      <div className="mt-3 text-xs text-soft">
        Enter أو السهم لتحت يحفظ السطر وينزل للي بعده · السهم لفوق يرجع · القيمة بتتحفظ لوحدها لما تسيب الخانة
      </div>
      {note && <div className="mt-2 text-xs font-bold text-bad-ink">{note}</div>}
    </div>
  );
}
