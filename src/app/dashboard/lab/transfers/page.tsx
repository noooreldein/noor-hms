'use client';
/**
 * Branch to central lab: the boxes.
 *
 * A branch draws blood it cannot run. What leaves the branch travels as one box with one manifest,
 * and the manifest has one job: every barcode in the box gets an answer. Received, missing or
 * rejected, a sample is accounted for — and until it is, the box cannot close. A box that closes
 * with a barcode unanswered is a sample nobody can find later, which is the failure the manifest
 * exists to prevent.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ref } from '@/components/Ref';
import { api } from '@/lib/client';
import { Badge } from '@/components/ui/Badge';
import { arabicCount, COUNTS } from '@/lib/arabic-count';
import { isoToDdMmYyyy, toArabicDigits } from '@/lib/format';
import { ITEM_LABEL, RECEIVED_AR, MISSING_AR, REJECTED_AR } from '@/lib/lab/transfer-labels';
import { PersonName } from '@/components/PersonName';

const STATUS: Record<string, { tone: 'gray' | 'amber' | 'green' | 'red'; label: string }> = {
  OPEN: { tone: 'gray', label: 'بيتجهز' },
  IN_TRANSIT: { tone: 'amber', label: 'في الطريق' },
  CLOSED: { tone: 'green', label: 'مغلق' },
  PACKED: { tone: 'gray', label: ITEM_LABEL.PACKED },
  RECEIVED: { tone: 'green', label: RECEIVED_AR },
  MISSING: { tone: 'red', label: MISSING_AR },
  REJECTED: { tone: 'red', label: REJECTED_AR },
};

interface WorkItem { id: string; barcode: string; container: string | null; collectedAt: string | null; order: { reportNo: number | null; patient: { name: string } } }
interface Transfer { id: string; number: string; toLab: string; courier: string | null; status: string; packedAt: string; packedByName: string | null; fromBranch: string; counts: { total: number; packed: number; received: number; missing: number; rejected: number; other: number } }

export default function TransfersPage() {
  const [data, setData] = useState<{ transfers: Transfer[]; worklist: WorkItem[]; site: { name: string; numeralStyle: string } | null } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [packOpen, setPackOpen] = useState(false);
  const [toLab, setToLab] = useState('المعمل المركزي');
  const [courier, setCourier] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [err, setErr] = useState('');

  const style = data?.site?.numeralStyle ?? 'LATIN';
  const day = (iso: string | null | undefined) => {
    const d = isoToDdMmYyyy(iso ?? null);
    return style === 'ARABIC_INDIC' ? toArabicDigits(d) : d;
  };
  const num = (n: number | string) => (style === 'ARABIC_INDIC' ? toArabicDigits(n) : String(n));

  const load = useCallback(() => {
    api('/api/lab/transfers').then(setData as any).catch(() => setData({ transfers: [], worklist: [], site: null }));
  }, []);
  useEffect(() => { load(); }, [load]);

  const openTransfer = useCallback((id: string) => {
    setOpenId(id);
    api(`/api/lab/transfers/${id}`).then(setDetail as any).catch(() => setDetail(null));
  }, []);

  const act = async (id: string, body: any) => {
    setErr('');
    try {
      await api(`/api/lab/transfers/${id}`, { method: 'POST', body });
      load();
      if (openId === id) openTransfer(id);
    } catch (e: any) {
      setErr(e?.message ?? 'تعذر تنفيذ الطلب');
    }
  };

  const pack = async () => {
    setErr('');
    try {
      await api('/api/lab/transfers', { method: 'POST', body: { specimenIds: picked, toLab, courier } });
      setPicked([]);
      setPackOpen(false);
      setCourier('');
      load();
    } catch (e: any) {
      setErr(e?.message ?? 'تعذر إنشاء الصندوق');
    }
  };

  const worklist = data?.worklist ?? [];
  const transfers = data?.transfers ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-ink">التحويل للمعمل المركزي</h1>
          <div className="text-xs text-soft">
            {data?.site?.name ?? ''} · {arabicCount(worklist.length, COUNTS.sample)} في انتظار صندوق
          </div>
        </div>
        <button
          onClick={() => setPackOpen(true)}
          disabled={!picked.length}
          className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-extrabold text-primary-ink disabled:opacity-40"
        >
          {picked.length ? `صندوق جديد · ${arabicCount(picked.length, COUNTS.sample)}` : 'صندوق جديد'}
        </button>
      </div>

      {err && <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">{err}</div>}

      {packOpen && (
        <div className="rounded-2xl border border-line bg-surface p-3">
          <div className="mb-2 text-sm font-extrabold text-ink">صندوق لـ {arabicCount(picked.length, COUNTS.sample)}</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs font-bold text-soft">
              رايح فين
              <input value={toLab} onChange={e => setToLab(e.target.value)} className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-sm font-normal text-ink" />
            </label>
            <label className="text-xs font-bold text-soft">
              مين بيوصّله
              <input value={courier} onChange={e => setCourier(e.target.value)} placeholder="اسم الكوريير أو العربية" className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-sm font-normal text-ink" />
            </label>
          </div>
          <div className="mt-2 flex gap-2">
            <button onClick={pack} className="rounded-xl bg-primary-600 px-3 py-1.5 text-xs font-extrabold text-primary-ink">اعمل الصندوق</button>
            <button onClick={() => setPackOpen(false)} className="rounded-xl border border-line px-3 py-1.5 text-xs font-bold text-soft">إلغاء</button>
          </div>
        </div>
      )}

      {!!worklist.length && (
        <div className="rounded-2xl border border-line bg-surface">
          <div className="border-b border-line px-3 py-2 text-xs font-extrabold text-soft">في المعمل، وليس في صندوق</div>
          <div className="divide-y divide-line">
            {worklist.map(w => (
              <label key={w.id} className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={picked.includes(w.id)}
                  onChange={e => setPicked(p => (e.target.checked ? [...p, w.id] : p.filter(x => x !== w.id)))}
                />
                <span className="font-mono text-xs text-ink" dir="ltr">{w.barcode}</span>
                <PersonName name={w.order.patient.name} className="min-w-0 flex-1 text-ink" />
                <Ref value={w.container} className="w-[4.5rem] rounded bg-canvas px-1.5 py-0.5 text-center font-mono text-[11px] text-ink" />
                <span className="text-xs text-soft">{day(w.collectedAt)}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2">
        {transfers.map(t => (
          <button key={t.id} onClick={() => openTransfer(t.id)} className="w-full rounded-2xl border border-line bg-surface px-3 py-2 text-right">
            <div className="flex flex-wrap items-center gap-2">
              <Ref value={t.number} className="font-mono text-xs font-bold text-ink" />
              <Badge tone={STATUS[t.status]?.tone ?? 'gray'}>{STATUS[t.status]?.label ?? t.status}</Badge>
              {/* the desk wants both ends of the trip; a phone has no room for the source, and the
                  row already sits inside that lab — so the phone gets the destination on its own line */}
              <span className="hidden min-w-0 flex-1 truncate text-sm font-bold text-ink sm:block">{t.fromBranch} ← {t.toLab}</span>
              <span className="text-xs text-soft">{day(t.packedAt)}</span>
            </div>
            <div className="mt-0.5 text-sm font-bold text-ink sm:hidden">رايح: {t.toLab}</div>
            <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-soft">
              <span>{arabicCount(t.counts.total, COUNTS.sample)}</span>
              <span>{RECEIVED_AR} {num(t.counts.received)}</span>
              {!!t.counts.packed && <span className="font-bold text-amber-700">بلا رد بعد {num(t.counts.packed)}</span>}
              {!!t.counts.missing && <span className="font-bold text-red-700">مفقودة {num(t.counts.missing)}</span>}
              {!!t.counts.rejected && <span className="font-bold text-red-700">مرفوضة {num(t.counts.rejected)}</span>}
              {!!t.counts.other && <span>{num(t.counts.other)} حالة أخرى</span>}
              {t.courier && <span>مع {t.courier}</span>}
              {t.packedByName && <span>جهّزه {t.packedByName}</span>}
            </div>
          </button>
        ))}
        {!transfers.length && <div className="py-8 text-center text-sm text-soft">لا توجد صناديق بعد</div>}
      </div>

      {openId && detail && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={() => setOpenId(null)}>
          <div className="max-h-[90vh] w-full max-w-[720px] overflow-auto rounded-t-2xl bg-surface p-4 sm:rounded-2xl" onClick={e => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <div>
                <div className="font-mono text-sm font-extrabold text-ink"><Ref value={detail.number} /></div>
                <div className="text-xs text-soft">{detail.fromBranch} ← {detail.toLab} · {day(detail.packedAt)}</div>
                <div className="mt-0.5 flex flex-wrap gap-x-3 text-[11px] text-soft">
                  <span>الكوريير: {detail.courier || '—'}</span>
                  <span>جهّزه: {detail.packedByName || '—'}</span>
                </div>
              </div>
              <Badge tone={STATUS[detail.status]?.tone ?? 'gray'}>{STATUS[detail.status]?.label ?? detail.status}</Badge>
            </div>

            <div className="mb-3 flex flex-wrap gap-2">
              {detail.status === 'OPEN' && (
                <button onClick={() => act(detail.id, { action: 'dispatch' })} className="rounded-xl bg-primary-600 px-3 py-1.5 text-xs font-extrabold text-primary-ink">اتسلّم للكوريير</button>
              )}
              <a href={`/dashboard/lab/transfers/${detail.id}/manifest`} className="rounded-xl border border-line px-3 py-1.5 text-xs font-bold text-soft">بيان الصندوق للطباعة</a>
              <button
                onClick={() => act(detail.id, { action: 'close' })}
                disabled={detail.status === 'CLOSED'}
                className="rounded-xl border border-line px-3 py-1.5 text-xs font-bold text-soft disabled:opacity-40"
              >
                اقفل الصندوق
              </button>
            </div>

            <div className="divide-y divide-line">
              {detail.items.map((it: any) => (
                <div key={it.id} className="py-2">
                  <div className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-2">
                    <span className="font-mono text-xs font-bold text-ink" dir="ltr">{it.barcode}</span>
                    <span className="min-w-0 truncate text-sm text-ink">{it.specimen?.order?.patient?.name ?? '—'}</span>
                    <span className="rounded bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink" dir="ltr">{it.specimen?.container ?? '—'}</span>
                    <Badge tone={STATUS[it.status]?.tone ?? 'gray'}>{STATUS[it.status]?.label ?? it.status}</Badge>
                  </div>
                  {it.reason && <div className="mt-1 text-[11px] text-red-700">السبب: {it.reason}</div>}
                  {detail.status !== 'CLOSED' && it.status !== 'RECEIVED' && (
                    <ReceiveRow onAnswer={(status: string, reason: string) => act(detail.id, { action: 'receive', barcode: it.barcode, status, reason })} />
                  )}
                </div>
              ))}
            </div>
            <div className="mt-3 text-[11px] text-soft">
              لا يُغلق الصندوق حتى يأخذ كل باركود رداً: {RECEIVED_AR}، أو {MISSING_AR}، أو {REJECTED_AR} بسبب.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** One barcode's answer: received, or missing/rejected with the reason it is owed. */
function ReceiveRow({ onAnswer }: { onAnswer: (status: string, reason: string) => void }) {
  const [reason, setReason] = useState('');
  const [mode, setMode] = useState<'RECEIVED' | 'MISSING' | 'REJECTED' | null>(null);
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1">
      <button onClick={() => onAnswer('RECEIVED', '')} className="rounded-lg bg-green-600 px-2 py-1 text-[11px] font-extrabold text-white">{RECEIVED_AR}</button>
      {(['MISSING', 'REJECTED'] as const).map(s => (
        <button key={s} onClick={() => setMode(m => (m === s ? null : s))} className="rounded-lg border border-line px-2 py-1 text-[11px] font-bold text-soft">
          {s === 'MISSING' ? 'مفقودة' : 'مرفوضة'}
        </button>
      ))}
      {mode && (
        <>
          <input
            value={reason}
            onChange={e => setReason(e.target.value)}
            placeholder={mode === 'MISSING' ? 'مين شافها آخر مرة / فين ضاعت' : 'سبب الرفض: أنبوب غلط، دم متحلل…'}
            className="min-w-[160px] flex-1 rounded-lg border border-line px-2 py-1 text-[11px] text-ink"
          />
          <button
            disabled={!reason.trim()}
            onClick={() => { onAnswer(mode, reason); setReason(''); setMode(null); }}
            className="rounded-lg bg-ink px-2 py-1 text-[11px] font-extrabold text-white disabled:opacity-40"
          >
            سجّل
          </button>
        </>
      )}
    </div>
  );
}
