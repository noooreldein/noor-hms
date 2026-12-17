'use client';
/**
 * The outbound queue.
 *
 * Nothing here sends. A notice arrives as a draft with the printed report attached, a
 * named person reads it, and only then does it become approved — and what they approved is
 * the file's bytes and the words on the screen. Approving a batch is allowed; the batch is
 * the list shown, ticked one by one.
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/client';
import { PersonName } from '@/components/PersonName';

interface Notice {
  id: string;
  kind: string;
  channel: string;
  status: string;
  body: string;
  patientName: string;
  patientPhone: string | null;
  preparedByName: string | null;
  preparedAt: string;
  approvedByName: string | null;
  approvedAt: string | null;
  orderId: string | null;
  filePath?: string | null;
  fileHash?: string | null;
  fileBytes?: number | null;
}

const KIND: Record<string, string> = {
  RESULT_READY: 'التقرير جاهز',
  VISIT_REMINDER: 'تذكير زيارة',
  OTHER: 'رسالة',
};

function when(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-GB')} ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

export default function NoticesPage() {
  const [tab, setTab] = useState<'DRAFT' | 'APPROVED' | 'SENT'>('DRAFT');
  const [rows, setRows] = useState<Notice[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const load = useCallback(() => {
    setRows(null);
    setPicked(new Set());
    api(`/api/lab/notices?status=${tab}`)
      .then(res => setRows((res as any)?.notices ?? listOf<Notice>(res)))
      .catch(() => setRows([]));
  }, [tab]);
  useEffect(() => { load(); }, [load]);

  async function approveOne(id: string) {
    setBusy(true);
    setNote('');
    try {
      await api(`/api/lab/notices/${id}/approve`, { method: 'POST' });
      load();
    } catch (e: any) {
      setNote(e?.message ?? 'تعذر الاعتماد');
    } finally {
      setBusy(false);
    }
  }

  async function approvePicked() {
    if (!picked.size) return;
    setBusy(true);
    setNote('');
    try {
      const res = await api<any>('/api/lab/notices/approve-bulk', { method: 'POST', body: { ids: [...picked] } });
      setNote(`اعتُمد ${res.approved}${res.refused ? ` — و${res.refused} مرفوض` : ''}`);
      load();
    } catch (e: any) {
      setNote(e?.message ?? 'تعذر الاعتماد');
    } finally {
      setBusy(false);
    }
  }

  async function cancelOne(id: string) {
    setBusy(true);
    try {
      await api(`/api/lab/notices/${id}/cancel`, { method: 'POST' });
      load();
    } catch (e: any) {
      setNote(e?.message ?? 'تعذر الإلغاء');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold">إشعارات المرضى</h1>
        <Link href="/dashboard/lab/worklist" className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">رجوع</Link>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {([['DRAFT', 'بانتظار الاعتماد'], ['APPROVED', 'معتمدة'], ['SENT', 'أُرسلت']] as const).map(([key, label]) => (
          <button key={key} onClick={() => setTab(key)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${tab === key ? 'bg-primary-600 text-primary-ink' : 'border border-line text-soft'}`}>
            {label}
          </button>
        ))}
        {tab === 'DRAFT' && picked.size > 0 && (
          <button onClick={approvePicked} disabled={busy}
            className="ms-auto rounded-xl bg-primary-600 px-3 py-2 text-xs font-extrabold text-primary-ink disabled:opacity-50">
            اعتمد المحدد ({picked.size})
          </button>
        )}
      </div>

      {note && <div className="mb-3 rounded-xl bg-canvas px-3 py-2 text-xs font-bold text-soft">{note}</div>}

      {rows === null ? (
        <div className="text-sm text-soft">جاري التحميل...</div>
      ) : !rows.length ? (
        <div className="rounded-2xl border border-line bg-surface py-10 text-center text-sm text-soft">
          لا توجد رسائل في هذه الحالة
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map(r => {
            const file = (r as any).filePath as string | null | undefined;
            const hash = (r as any).fileHash as string | null | undefined;
            return (
              <div key={r.id} className="rounded-2xl border border-line bg-surface p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {tab === 'DRAFT' && (
                        <input type="checkbox" checked={picked.has(r.id)}
                          onChange={e => setPicked(prev => {
                            const next = new Set(prev);
                            e.target.checked ? next.add(r.id) : next.delete(r.id);
                            return next;
                          })}
                          className="h-4 w-4" aria-label={`اختر ${r.patientName}`} />
                      )}
                      <span className="text-sm font-extrabold text-ink"><PersonName name={r.patientName} /></span>
                      <span className="text-xs text-soft">{KIND[r.kind] ?? r.kind}</span>
                    </div>
                    {/* the words are boilerplate: a report is ready and where to get it */}
                    <div className="mt-1 text-xs text-ink">{r.body}</div>
                    <div className="mt-1 text-[11px] text-soft">
                      جهّزها {r.preparedByName ?? '—'} · {when(r.preparedAt)}
                      {r.approvedByName && <> · اعتمدها {r.approvedByName} · {when(r.approvedAt)}</>}
                    </div>
                    <div className="mt-1 text-[11px]">
                      {file ? (
                        <span className="text-ok-ink">
                          التقرير المرفق: تقرير-{r.orderId ? 'الطلب' : ''} {Math.max(1, Math.round(((r as any).fileBytes ?? 0) / 1024))} ك.ب
                          {' '}<span dir="ltr" className="font-mono text-[10px] text-soft">{hash?.slice(0, 12)}…</span>
                        </span>
                      ) : (
                        <span className="text-warn-ink">
                          لا يوجد تقرير مرفق — يجب توليده أولاً:
                          {' '}<span dir="ltr" className="font-mono text-[10px]">NOTICE={r.id} ORDER={r.orderId} node scripts/notice-render.mjs</span>
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {r.orderId && (
                      <Link href={`/dashboard/lab/report/${r.orderId}`} className="rounded-xl border border-line px-3 py-2 text-xs font-bold text-ink">
                        التقرير
                      </Link>
                    )}
                    {tab === 'DRAFT' && (
                      <>
                        <button onClick={() => approveOne(r.id)} disabled={busy || !file}
                          title={file ? undefined : 'لا يوجد تقرير مرفق'}
                          className="rounded-xl bg-primary-600 px-3 py-2 text-xs font-extrabold text-primary-ink disabled:opacity-40">
                          اعتمد
                        </button>
                        <button onClick={() => cancelOne(r.id)} disabled={busy}
                          className="rounded-xl border border-line px-3 py-2 text-xs font-bold text-soft">
                          إلغاء
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
