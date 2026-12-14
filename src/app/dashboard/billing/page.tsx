'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, listOf } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Table } from '@/components/ui/Table';
import { Badge, statusBadge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { StatCard } from '@/components/ui/StatCard';
import { SearchBox } from '@/components/ui/SearchBox';
import { DateField } from '@/components/ui/DateField';
import { useToast } from '@/components/ui/Toast';
import { resolutionLabel } from '@/lib/invoice-status';
import { isOverdue } from '@/lib/invoice-status';
import { fmtDrawerDiff, fmtEGP, invoiceTotals, readAmount } from '@/lib/money';
import { fmtDate } from '@/lib/dates';
import { doctorName } from '@/lib/format';
import { Ident } from '@/components/ui/Ident';
import { DateText } from '@/components/Unit';

const METHOD_LABEL: Record<string, string> = {
  CASH: 'كاش', CARD: 'بطاقة', WALLET: 'محفظة إلكترونية', TRANSFER: 'تحويل بنكي', OTHER: 'أخرى',
};
const METHODS = Object.keys(METHOD_LABEL);

interface DraftLine { description: string; qty: string; price: string }

/** Everything on this screen is piastres; the fields hold what was typed. */
const emptyDraft = () => ({
  patientId: '', doctorId: '', payerId: '', dueAt: '',
  taxPercent: '', discount: '', discountPercent: '',
  lines: [{ description: 'كشف طبي', qty: '1', price: '' }] as DraftLine[],
});

const qtyOf = (line: DraftLine) => {
  const n = Number(String(line.qty).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Parse the typed price once, so the live total is the total that will be saved. */
function draftTotals(draft: { lines: DraftLine[]; taxPercent: string; discount: string; discountPercent: string }) {
  const parsed = draft.lines.map(l => readAmount(l.price));
  const lines = draft.lines.map((l, i) => ({
    unitMinor: parsed[i].ok ? parsed[i].minor : 0,
    qty: qtyOf(l),
  }));
  const taxBp = Math.round((Number(draft.taxPercent.replace(/[^\d.]/g, '')) || 0) * 100);
  const discountBp = Math.round((Number(draft.discountPercent.replace(/[^\d.]/g, '')) || 0) * 100);
  const fixed = draft.discount ? readAmount(draft.discount) : { ok: true as const, minor: 0 };
  const rules = {
    taxBp,
    ...(fixed.ok && fixed.minor > 0 ? { discountMinor: fixed.minor } : {}),
    ...(!(fixed.ok && fixed.minor > 0) && discountBp > 0 ? { discountBp } : {}),
  };
  return { totals: invoiceTotals(lines, rules), parsed, rules };
}

export default function BillingPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>({ invoicedMinor: 0, paidMinor: 0, outstandingMinor: 0 });
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  // The order the table is read in. Oldest due date first is the desk's order — the money
  // that has waited longest is the money to chase — so the late invoice is the first row
  // and the sort is a header you can click, not a hidden default.
  const [order, setOrder] = useState<'due' | 'due-desc'>('due');
  const [patients, setPatients] = useState<any[]>([]);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [payers, setPayers] = useState<any[]>([]);
  const [payersOpen, setPayersOpen] = useState(false);
  const [newPayer, setNewPayer] = useState<any>({ name: '', coveragePercent: '', kind: 'COMPANY' });
  const [payerStatement, setPayerStatement] = useState<any>(null);
  const [draft, setDraft] = useState<any>(null);
  const [payFor, setPayFor] = useState<any>(null);
  const [delId, setDelId] = useState<any>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  // the decision a cancelled visit left on an invoice
  const [resolveFor, setResolveFor] = useState<any>(null);
  const [resolveBusy, setResolveBusy] = useState(false);
  const [resolutionFilter, setResolutionFilter] = useState('');
  const [noteFor, setNoteFor] = useState<any>(null);
  const [noteBusy, setNoteBusy] = useState(false);
  const { toast } = useToast();

  const load = useCallback(() => {
    const params = new URLSearchParams({ pageSize: '100' });
    if (q) params.set('q', q);
    if (status) params.set('status', status);
    if (resolutionFilter) params.set('resolution', resolutionFilter);
    params.set('sort', order);
    api<any>(`/api/invoices?${params}`)
      .then(res => { setRows(res.items ?? []); setTotal(res.total ?? 0); setSummary(res.summary ?? {}); })
      .catch(e => toast(e.message, 'err'));
  }, [q, status, order, resolutionFilter, toast]);

  useEffect(load, [load]);
  useEffect(() => {
    api('/api/patients?pageSize=200').then((r: any) => setPatients(r.items ?? r)).catch(() => {});
    api('/api/doctors').then(d => setDoctors(listOf(d))).catch(() => {});
    api('/api/payers').then(r => setPayers(listOf(r))).catch(() => {});
  }, []);

  const [noteForm, setNoteForm] = useState({ amount: '', reason: 'CANCELLED_VISIT', reasonNote: '' });

  useEffect(() => {
    if (!noteFor) return;
    const received = noteFor.paidMinor + (noteFor.payerPaidMinor ?? 0);
    const available = Math.max(0, received - (noteFor.creditedMinor ?? 0));
    setNoteForm({ amount: (available / 100).toFixed(2), reason: 'CANCELLED_VISIT', reasonNote: '' });
  }, [noteFor]);

  const issueNote = async () => {
    if (!noteFor) return;
    const amount = readAmount(noteForm.amount);
    if (!amount.ok || amount.minor <= 0) return toast('اكتب مبلغ صحيح', 'err');
    setNoteBusy(true);
    try {
      await api(`/api/invoices/${noteFor.id}/credit-notes`, {
        method: 'POST',
        body: {
          amountMinor: amount.minor,
          reason: noteForm.reason,
          reasonNote: noteForm.reason === 'OTHER' ? noteForm.reasonNote : null,
        },
      });
      toast('الإشعار اتسجل', 'ok');
      setNoteFor(null);
      load();
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setNoteBusy(false);
    }
  };

  const resolve = async (kind: 'VOID' | 'CREDIT_NOTE') => {
    if (!resolveFor) return;
    setResolveBusy(true);
    try {
      await api(`/api/invoices/${resolveFor.id}/resolve`, { method: 'POST', body: { kind } });
      toast(kind === 'VOID' ? 'الفاتورة اتلغت' : 'اتسجلت إنها محتاجة إشعار دائن', 'ok');
      setResolveFor(null);
      load();
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setResolveBusy(false);
    }
  };

  const openForm = () => {
    if (!patients.length) return toast('أضف مريضاً أولاً', 'err');
    setDraft({ ...emptyDraft(), patientId: patients[0].id });
  };

  const live = useMemo(() => (draft ? draftTotals(draft) : null), [draft]);

  const save = async () => {
    if (!draft || !live) return;
    if (!live.totals.totalMinor) return toast('أضف بنداً بسعر صحيح', 'err');
    const badLine = live.parsed.findIndex(p => !p.ok);
    if (badLine >= 0) return toast(`البند ${badLine + 1}: ${(live.parsed[badLine] as any).error}`, 'err');
    try {
      await api('/api/invoices', {
        method: 'POST',
        body: {
          patientId: draft.patientId,
          payerId: draft.payerId || undefined,
          doctorId: draft.doctorId || null,
          dueAt: draft.dueAt || null,
          taxBp: live.rules.taxBp ?? 0,
          discountBp: (live.rules as any).discountBp ?? 0,
          discountMinor: (live.rules as any).discountMinor ?? 0,
          lines: draft.lines.map((l: DraftLine, i: number) => ({
            description: l.description,
            qty: qtyOf(l),
            unitMinor: live.parsed[i].ok ? (live.parsed[i] as any).minor : 0,
          })),
        },
      });
      toast('تم إصدار الفاتورة ✓');
      setDraft(null);
      load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const setLine = (i: number, patch: Partial<DraftLine>) =>
    setDraft((d: any) => ({ ...d, lines: d.lines.map((x: DraftLine, xi: number) => xi === i ? { ...x, ...patch } : x) }));

  return (
    <>
      <DrawerCard />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="إجمالي الفواتير (الكل)" value={summary.invoicedMinor ?? 0} format="money" />
        {/* collected and outstanding are ordinary figures, not good news and a
            fault: an unpaid invoice is a receivable, so neither is coloured */}
        <StatCard label="محصّل من الفواتير" value={summary.paidMinor ?? 0} format="money" />
        <StatCard label="مستحق على الفواتير" value={summary.outstandingMinor ?? 0} format="money"
          sub={(summary.overdueMinor ?? 0) > 0 ? `منه ${fmtEGP(summary.overdueMinor)} فات ميعادها` : 'مفيش حاجة فات ميعادها'} />
        {/* every card on this row describes the period; the table below describes the
            filter. A filtered list is a way of working, not a different month. */}
        <StatCard label="عدد الفواتير" value={summary.count ?? total} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-extrabold">الفواتير</h1>
        <div className="grow" />
        <SearchBox value={q} onChange={setQ} placeholder="بحث باسم المريض..." />
        <select
          className={`inp max-w-48 ${resolutionFilter || status ? 'border-primary-600 bg-primary-50 font-semibold text-primary-700' : ''}`}
          value={resolutionFilter ? `__${resolutionFilter}` : status}
          onChange={e => {
            const v = e.target.value;
            if (v.startsWith('__')) { setResolutionFilter(v.slice(2)); setStatus(''); }
            else { setResolutionFilter(''); setStatus(v); }
          }}>
          <option value="">كل الحالات</option>
          <option value="UNPAID">غير مدفوعة</option>
          <option value="PARTIAL">مدفوعة جزئياً</option>
          <option value="PAID">مدفوعة</option>
          {/* a resolution is not a money status, so choosing one clears the other: a
              screen that filtered by both at once would answer neither question */}
          <option value="__pending">الزيارة اتلغت — محتاجة قرار</option>
          <option value="__credit-note">محتاج إشعار دائن</option>
          <option value="__void">ملغية</option>
        </select>
        <Button variant="outline" onClick={() => setPayersOpen(true)}>جهات التحمل</Button>
        <Button onClick={openForm}>+ فاتورة جديدة</Button>
      </div>

      <div className="card card-body p-0">
        <Table cols={[
          'الرقم', 'المريض', 'التاريخ',
          <button key="due" onClick={() => setOrder(order === 'due' ? 'due-desc' : 'due')}
            aria-label={order === 'due' ? 'ترتيب حسب تاريخ الاستحقاق، الأقدم أولاً' : 'ترتيب حسب تاريخ الاستحقاق، الأحدث أولاً'}
            className="inline-flex items-center gap-1 transition hover:text-primary-700">
            تستحق
            <span className="text-[9px]" aria-hidden>{order === 'due' ? '▲' : '▼'}</span>
          </button>,
          'الإجمالي', 'المدفوع', 'المتبقي', 'الحالة', '']} rows={rows}
          headClasses={['hidden sm:table-cell', '', 'hidden sm:table-cell', 'hidden sm:table-cell', 'hidden sm:table-cell', 'hidden sm:table-cell', 'hidden sm:table-cell', '', '']}
          render={inv => {
            const s = statusBadge(inv.status);
            // red means one thing on this screen: the money is past its due date
            const late = isOverdue(inv);
            // an invoice whose visit was cancelled is not a debt: it is a decision, and the
            // badge says which one is owed rather than showing a money state nobody acts on
            const resolution = resolutionLabel(inv);
            return [
              <td key="n" className="td hidden font-mono text-xs sm:table-cell"><Ident>{inv.number}</Ident></td>,
              // the doctor moves under the patient: it repeats on every row of a filtered
              // list, and as its own column it cost enough width that a full Arabic name
              // wrapped to three lines
              <td key="p" className="td whitespace-nowrap font-semibold">
                {inv.patient}
                {inv.doctor && <div className="text-[11px] font-normal text-soft">{doctorName(inv.doctor)}</div>}
              </td>,
              <td key="d" className="td hidden whitespace-nowrap font-mono text-xs text-soft sm:table-cell">
                <DateText value={inv.issuedAt} />
              </td>,
              // the due date has its own column because it is the order this screen is read
              // in: as a sub-line under the issue date it was neither sortable nor scannable
              <td key="due" className="td hidden whitespace-nowrap font-mono text-xs sm:table-cell">
                {inv.dueAt
                  ? <span className={late ? 'font-bold text-bad-ink' : 'text-soft'}><DateText value={inv.dueAt} /></span>
                  : '—'}
              </td>,
              <td key="t" className="td hidden whitespace-nowrap font-mono font-bold sm:table-cell">{fmtEGP(inv.totalMinor)}</td>,
              <td key="pd" className="td hidden whitespace-nowrap font-mono text-xs sm:table-cell">
                {/* money received on this invoice, from whoever sent it: the
                    row has to add up against الإجمالي and المتبقي */}
                {fmtEGP(inv.paidMinor + (inv.payerPaidMinor ?? 0))}
                {inv.payerPaidMinor ? <div className="text-[10px] font-sans text-soft">{(inv.payerPaidMinor / 100).toFixed(2)} من جهة</div> : null}
              </td>,
              <td key="b" className="td whitespace-nowrap font-mono text-xs">{inv.balanceMinor ? fmtEGP(inv.balanceMinor) : '—'}</td>,
              <td key="s" className="td whitespace-nowrap">
                {resolution
                  ? <Badge tone={inv.resolutionKind === 'VOID' ? 'gray' : 'amber'} shape={inv.resolutionKind === 'VOID' ? 'text' : 'outline'}>{resolution}</Badge>
                  : <Badge tone={late ? 'red' : s.tone}>{late ? 'فات ميعادها' : s.label}</Badge>}
              </td>,
              <td key="a" className="td !px-1">
                {/* Row actions are quiet: the one filled accent on this page is
                    «+ فاتورة جديدة», so a receptionist's eye lands on starting an
                    invoice rather than on thirty identical rows. Deleting lives
                    behind the same overflow menu at every width — it is soft and
                    audited, but it still should not sit in the open on a money
                    table where a stray click costs an invoice number. */}
                <div className="hidden items-center justify-end gap-1.5 whitespace-nowrap sm:flex">
                  {inv.balanceMinor > 0 && <Button size="sm" variant="outline" onClick={() => setPayFor(inv)}>تحصيل</Button>}{' '}
                  <Button size="sm" variant="outline" onClick={() => setPayFor(inv)}>الدفعات</Button>{' '}
                  <div className="relative">
                        <button aria-label="إجراءات أكتر" onClick={() => setMenuFor(menuFor === inv.id ? null : inv.id)}
                          className="rounded-lg border border-line bg-surface px-2.5 py-1 text-sm leading-6 text-soft">⋯</button>
                        {menuFor === inv.id && (<>
                          <div className="fixed inset-0 z-40" onClick={() => setMenuFor(null)} />
                          <div className="absolute end-0 top-full z-50 mt-1 w-36 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-float">
                            <a href={`/api/invoices/${inv.id}/pdf`} target="_blank" rel="noreferrer"
                              className="block w-full px-3 py-2 text-start text-xs hover:bg-canvas">طباعة</a>
                            {inv.visitCancelledAt && !inv.resolutionKind && (
                              <button className="block w-full px-3 py-2 text-start text-xs font-semibold hover:bg-canvas"
                                onClick={() => { setMenuFor(null); setResolveFor(inv); }}>قرار الفاتورة</button>
                            )}
                            {inv.visitCancelledAt && (inv.creditedMinor ?? 0) < inv.paidMinor + (inv.payerPaidMinor ?? 0) && (
                              <button className="block w-full px-3 py-2 text-start text-xs hover:bg-canvas"
                                onClick={() => { setMenuFor(null); setNoteFor(inv); }}>إصدار إشعار دائن</button>
                            )}
                            <button disabled={inv.paidMinor + (inv.payerPaidMinor ?? 0) > 0}
                              title={inv.paidMinor + (inv.payerPaidMinor ?? 0) > 0 ? 'الفاتورة عليها دفعات — بتتشال من القائمة بس مش بتتحذف' : undefined}
                              className="block w-full px-3 py-2 text-start text-xs text-bad-ink hover:bg-bad-fill disabled:opacity-45 disabled:hover:bg-transparent"
                              onClick={() => { setMenuFor(null); setDelId(inv); }}>حذف الفاتورة</button>
                          </div>
                        </>)}
                      </div>
                </div>
                <div className="flex items-center justify-end sm:hidden">
                  <div className="relative">
                    <button aria-label="إجراءات أكتر" onClick={() => setMenuFor(menuFor === inv.id ? null : inv.id)}
                      className="rounded-lg border border-line bg-surface px-2.5 py-1 text-sm leading-6 text-soft">⋯</button>
                    {menuFor === inv.id && (<>
                      <div className="fixed inset-0 z-40" onClick={() => setMenuFor(null)} />
                      <div className="absolute end-0 top-full z-50 mt-1 w-36 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-lg">
                        {inv.balanceMinor > 0 && <button className="block w-full px-3 py-2 text-start text-xs font-semibold hover:bg-canvas" onClick={() => { setMenuFor(null); setPayFor(inv); }}>تحصيل</button>}
                        <button className="block w-full px-3 py-2 text-start text-xs hover:bg-canvas" onClick={() => { setMenuFor(null); setPayFor(inv); }}>الدفعات</button>
                        <a href={`/api/invoices/${inv.id}/pdf`} target="_blank" rel="noreferrer"
                          className="block w-full px-3 py-2 text-start text-xs hover:bg-canvas">طباعة</a>
                        <button disabled={inv.paidMinor + (inv.payerPaidMinor ?? 0) > 0}
                          title={inv.paidMinor + (inv.payerPaidMinor ?? 0) > 0 ? 'الفاتورة عليها دفعات — بتتشال من القائمة بس مش بتتحذف' : undefined}
                          className="block w-full px-3 py-2 text-start text-xs text-bad-ink hover:bg-bad-fill disabled:opacity-45 disabled:hover:bg-transparent"
                          onClick={() => { setMenuFor(null); setDelId(inv); }}>حذف</button>
                      </div>
                    </>)}
                  </div>
                </div>
              </td>,
            ];
          }} />
      </div>

      {resolveFor && (
        <Modal title="قرار الفاتورة" onClose={() => setResolveFor(null)} width={460}>
          <p className="text-sm leading-6">
            الفاتورة <b className="font-mono">{resolveFor.number}</b> لزيارة اتلغت.
            {' '}المبلغ <b className="font-mono">{fmtEGP(resolveFor.totalMinor)}</b>
            {' '}— المتحصل عليها <b className="font-mono">{fmtEGP(resolveFor.paidMinor + (resolveFor.payerPaidMinor ?? 0))}</b>.
          </p>
          <p className="mt-2 text-[11.5px] leading-6 text-soft">
            القرار مش بيمسح الفاتورة: بيسجل اللي اتعمل فيها، والزيارة وسجلها بيفضلوا في النظام.
          </p>
          <div className="mt-4 grid gap-2">
            <button
              disabled={resolveBusy || resolveFor.paidMinor + (resolveFor.payerPaidMinor ?? 0) > 0}
              title={resolveFor.paidMinor + (resolveFor.payerPaidMinor ?? 0) > 0
                ? 'عليها مبلغ متحصل — الفاتورة محتاجة إشعار دائن' : undefined}
              className="btn-outline btn-sm w-full disabled:opacity-45"
              onClick={() => resolve('VOID')}>
              إلغاء الفاتورة — مفيش مبلغ اتحصل عليها
            </button>
            <button
              disabled={resolveBusy || resolveFor.paidMinor + (resolveFor.payerPaidMinor ?? 0) <= 0}
              title={resolveFor.paidMinor + (resolveFor.payerPaidMinor ?? 0) <= 0
                ? 'مفيش مبلغ اتحصل على الفاتورة — مفيش حاجة تترد' : undefined}
              className="btn-outline btn-sm w-full text-start disabled:opacity-45"
              onClick={() => { setNoteFor(resolveFor); setResolveFor(null); }}>
              <span className="font-semibold">إصدار إشعار دائن</span>
              <span className="mt-1 block text-[11px] font-normal text-soft">
                بيرد المبلغ اللي اتحصل على زيارة اتلغت. الفاتورة والدفعة بيفضلوا زي ما هما، والإشعار هو اللي
                بيشرح الفرق بينهم.
              </span>
            </button>
          </div>
        </Modal>
      )}

      {noteFor && (
        <Modal title="إشعار دائن" onClose={() => setNoteFor(null)} width={480}>
          <p className="text-sm leading-6">
            فاتورة <b className="font-mono">{noteFor.number}</b> — <b>{noteFor.patient}</b>.
            {' '}المتحصل عليها <b className="font-mono">{fmtEGP(noteFor.paidMinor + (noteFor.payerPaidMinor ?? 0))}</b>
            {(noteFor.creditedMinor ?? 0) > 0 && <> ، اترد منها <b className="font-mono">{fmtEGP(noteFor.creditedMinor)}</b></>}.
          </p>
          <div className="mt-3 grid gap-2">
            <label className="field-label">المبلغ اللي هيرجع</label>
            <input className="inp" dir="ltr" inputMode="decimal" value={noteForm.amount}
              onChange={e => setNoteForm(f => ({ ...f, amount: e.target.value }))} />
            <label className="field-label">السبب</label>
            <select className="inp" value={noteForm.reason}
              onChange={e => setNoteForm(f => ({ ...f, reason: e.target.value }))}>
              <option value="CANCELLED_VISIT">زيارة اتلغت</option>
              <option value="WRONG_AMOUNT">مبلغ غلط</option>
              <option value="DUPLICATE">فاتورة مكررة</option>
              <option value="OTHER">سبب تاني</option>
            </select>
            {noteForm.reason === 'OTHER' && (
              <>
                <label className="field-label">اكتب السبب</label>
                <input className="inp" value={noteForm.reasonNote}
                  onChange={e => setNoteForm(f => ({ ...f, reasonNote: e.target.value }))} />
              </>
            )}
            <p className="text-[11px] leading-6 text-soft">
              الإشعار بيرد المبلغ على الورق: الفاتورة والدفعة بيفضلوا في السجل، والإشعار هو اللي بيشرح الفرق.
            </p>
            <div className="mt-1 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setNoteFor(null)}>سيبها زي ما هي</Button>
              <Button disabled={noteBusy} onClick={issueNote}>إصدار الإشعار</Button>
            </div>
          </div>
        </Modal>
      )}

      {payersOpen && (
        <Modal title="جهات التحمل — شركات وتأمين" onClose={() => { setPayersOpen(false); setPayerStatement(null); }} width={640}>
          {payerStatement ? (
            <>
              <div className="flex items-center justify-between">
                <div className="font-bold">{payerStatement.payer.name}</div>
                <Button size="sm" variant="outline" onClick={() => setPayerStatement(null)}>رجوع</Button>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
                <div><div className="text-xs text-soft">مستحق على الجهة</div><div className="font-mono font-bold">{fmtEGP(payerStatement.billedMinor)}</div></div>
                <div><div className="text-xs text-soft">وارد من الجهة</div><div className="font-mono font-bold">{fmtEGP(payerStatement.paidMinor)}</div></div>
                <div><div className="text-xs text-soft">الباقي</div><div className="font-mono font-bold">{fmtEGP(payerStatement.outstandingMinor)}</div></div>
              </div>
              {(payerStatement.creditedMinor ?? 0) > 0 && (
                <div className="mt-3 rounded-lg bg-canvas px-3 py-2 text-xs">
                  <div className="flex items-center justify-between font-bold">
                    <span>إشعارات دائن</span>
                    <span className="font-mono">{fmtEGP(payerStatement.creditedMinor)}</span>
                  </div>
                  {(payerStatement.creditNotes ?? []).map((n: any) => (
                    <div key={n.id} className="mt-1 flex items-center justify-between text-[11px] text-soft">
                      <Ident className="font-mono">{n.number}</Ident>
                      <span className="font-mono">{n.invoiceNumber}</span>
                      <span className="font-mono">{fmtEGP(n.amountMinor)}</span>
                      <a href={`/api/credit-notes/${n.id}/pdf`} target="_blank" rel="noreferrer"
                        className="underline decoration-dotted underline-offset-2">طباعة</a>
                    </div>
                  ))}
                </div>
              )}

              {(payerStatement.needsResolutionMinor ?? 0) > 0 && (
                <div className="mt-3 rounded-lg bg-warn-fill px-3 py-2 text-xs text-warn-ink">
                  <div className="flex items-center justify-between font-bold">
                    <span>محتاج قرار</span>
                    <span className="font-mono">{fmtEGP(payerStatement.needsResolutionMinor)}</span>
                  </div>
                  {(payerStatement.pendingResolution ?? []).map((i: any) => (
                    <div key={i.id} className="mt-1 flex items-center justify-between text-[11px]">
                      <Ident className="font-mono">{i.number}</Ident>
                      <span>{i.patient}</span>
                      <span className="font-mono">{fmtEGP(i.amountMinor)}</span>
                    </div>
                  ))}
                  <div className="mt-1 text-[10.5px]">مش محسوبة في «الباقي» — الزيارة اتلغت والفاتورة محتاجة قرار من شاشة الفواتير.</div>
                </div>
              )}

              <div className="mt-3 max-h-56 overflow-y-auto">
                {(payerStatement.invoices ?? []).map((i: any) => (
                  <div key={i.id} className="flex items-center justify-between border-b border-line py-1.5 text-xs last:border-0">
                    <Ident className="font-mono">{i.number}</Ident>
                    <span>{i.patient}</span>
                    <span className="font-mono">{fmtEGP(i.payerShareMinor)}</span>
                    <span className={i.remainingByPayerMinor ? 'text-warn-ink' : 'text-soft'}>
                      {i.remainingByPayerMinor ? `باقي ${fmtEGP(i.remainingByPayerMinor)}` : 'مسددة'}
                    </span>
                  </div>
                ))}
                {!(payerStatement.invoices ?? []).length && <div className="text-xs text-soft">مفيش فواتير على الجهة دي</div>}
              </div>
            </>
          ) : (
            <>
              <div className="mb-2 text-xs text-soft">
                الجهة بتتحمل نسبة من الفاتورة، والباقي على المريض. وارد الجهة بيتسجل لوحده ومش بيلمس حساب المريض.
              </div>
              {(payers ?? []).map((p: any) => (
                <div key={p.id} className="flex items-center justify-between border-b border-line py-2 text-sm last:border-0">
                  <span className="font-semibold">{p.name}</span>
                  <span className="text-xs text-soft">بتغطي {(p.coverageBp / 100).toFixed(0)}%</span>
                  <Button size="sm" variant="outline" onClick={async () => setPayerStatement(await api(`/api/payers/${p.id}`))}>كشف الحساب</Button>
                </div>
              ))}
              {!(payers ?? []).length && <div className="text-xs text-soft">مفيش جهات لسه</div>}
              <div className="mt-3 grid grid-cols-3 gap-2">
                <div><label className="field-label">الاسم</label>
                  <input className="inp" value={newPayer.name} onChange={e => setNewPayer({ ...newPayer, name: e.target.value })} /></div>
                <div><label className="field-label">التغطية %</label>
                  <input className="inp" dir="ltr" inputMode="decimal" value={newPayer.coveragePercent}
                    onChange={e => setNewPayer({ ...newPayer, coveragePercent: e.target.value })} /></div>
                <div className="flex items-end">
                  <Button size="sm" onClick={async () => {
                    const pct = Number(String(newPayer.coveragePercent).replace(/[^\d.]/g, ''));
                    await api('/api/payers', { method: 'POST', body: {
                      name: newPayer.name, kind: newPayer.kind,
                      coverageBp: Number.isFinite(pct) ? Math.round(pct * 100) : 0,
                    }});
                    setNewPayer({ name: '', coveragePercent: '', kind: 'COMPANY' });
                    setPayers(listOf(await api('/api/payers')));
                  }}>أضف جهة</Button>
                </div>
              </div>
            </>
          )}
        </Modal>
      )}

      {draft && live && (
        <Modal title="فاتورة جديدة" onClose={() => setDraft(null)} width={720}>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="field-label">المريض</label>
              <select className="inp" value={draft.patientId} onChange={e => setDraft({ ...draft, patientId: e.target.value })}>
                {patients.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label className="field-label">الطبيب (اختياري — لتقارير الأطباء)</label>
              <select className="inp" value={draft.doctorId} onChange={e => setDraft({ ...draft, doctorId: e.target.value })}>
                <option value="">بدون طبيب</option>
                {doctors.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="field-label">جهة التحمل (اختياري — شركة أو تأمين)</label>
              <select className="inp" value={draft.payerId} onChange={e => setDraft({ ...draft, payerId: e.target.value })}>
                <option value="">بدون — الفاتورة على المريض</option>
                {payers.map((p: any) => (
                  <option key={p.id} value={p.id}>{p.name} — بتغطي {(p.coverageBp / 100).toFixed(0)}%</option>
                ))}
              </select>
            </div>
            {draft.payerId && (() => {
              const payer = payers.find((p: any) => p.id === draft.payerId);
              const t = draftTotals(draft).totals;
              const payerShare = Math.round((t.totalMinor * (payer?.coverageBp ?? 0)) / 10000);
              return (
                <div className="col-span-2 rounded-xl bg-canvas px-3 py-2 text-xs">
                  الجهة بتتحمل <b className="font-mono">{fmtEGP(payerShare)}</b> والمريض <b className="font-mono">{fmtEGP(t.totalMinor - payerShare)}</b>
                </div>
              );
            })()}
          </div>

          <label className="field-label mt-3">البنود</label>
          {draft.lines.map((it: DraftLine, i: number) => (
            <div key={i} className="mb-2 grid grid-cols-12 gap-2">
              <input className="inp col-span-5" placeholder="البند" value={it.description}
                onChange={e => setLine(i, { description: e.target.value })} />
              <input className="inp col-span-2" dir="ltr" inputMode="decimal" placeholder="الكمية" value={it.qty}
                onChange={e => setLine(i, { qty: e.target.value })} />
              <input className="inp col-span-3" dir="ltr" inputMode="decimal" placeholder="السعر (ج.م)" value={it.price}
                onChange={e => setLine(i, { price: e.target.value })} />
              <div className="col-span-1 flex items-center justify-end font-mono text-xs text-soft">
                {fmtEGP((live.parsed[i].ok ? (live.parsed[i] as any).minor : 0) * qtyOf(it))}
              </div>
              <button className="btn-danger btn-sm col-span-1"
                onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_: DraftLine, xi: number) => xi !== i) })}>✕</button>
            </div>
          ))}
          <Button size="sm" variant="outline"
            onClick={() => setDraft({ ...draft, lines: [...draft.lines, { description: '', qty: '1', price: '' }] })}>+ بند</Button>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="field-label">ضريبة %</label>
              <input className="inp" dir="ltr" inputMode="decimal" placeholder="0" value={draft.taxPercent}
                onChange={e => setDraft({ ...draft, taxPercent: e.target.value })} />
            </div>
            <div>
              <label className="field-label">خصم (ج.م)</label>
              <input className="inp" dir="ltr" inputMode="decimal" placeholder="0" value={draft.discount}
                onChange={e => setDraft({ ...draft, discount: e.target.value, discountPercent: '' })} />
            </div>
            <div>
              <label className="field-label">أو خصم %</label>
              <input className="inp" dir="ltr" inputMode="decimal" placeholder="0" value={draft.discountPercent}
                onChange={e => setDraft({ ...draft, discountPercent: e.target.value, discount: '' })} />
            </div>
            <div>
              <label className="field-label">تاريخ الاستحقاق</label>
              <DateField value={draft.dueAt} onChange={iso => setDraft({ ...draft, dueAt: iso })} />
            </div>
          </div>

          <div className="mt-3 space-y-1 rounded-lg bg-primary-50 px-4 py-3 text-sm">
            <div className="flex justify-between"><span>الإجمالي قبل الخصم</span>
              <span className="font-mono">{fmtEGP(live.totals.subtotalMinor)}</span></div>
            {live.totals.discountMinor > 0 && (
              <div className="flex justify-between text-bad-ink"><span>الخصم</span>
                <span className="font-mono">- {fmtEGP(live.totals.discountMinor)}</span></div>
            )}
            {live.totals.taxMinor > 0 && (
              <div className="flex justify-between"><span>الضريبة ({draft.taxPercent}%)</span>
                <span className="font-mono">{fmtEGP(live.totals.taxMinor)}</span></div>
            )}
            <div className="flex justify-between border-t border-primary-200 pt-1 text-base font-extrabold">
              <span>الإجمالي</span><span className="font-mono">{fmtEGP(live.totals.totalMinor)}</span></div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDraft(null)}>إلغاء</Button>
            <Button onClick={save}>إصدار</Button>
          </div>
        </Modal>
      )}

      {payFor && <PaymentsModal invoice={payFor} onClose={() => { setPayFor(null); load(); }} />}

      {delId && (
        <Modal title="حذف الفاتورة" onClose={() => setDelId(null)} width={420}>
          <p className="text-sm leading-6">
            هتحذف فاتورة <b className="font-mono">{delId.number}</b> — <b>{delId.patient}</b> بمبلغ <b>{fmtEGP(delId.totalMinor)}</b>.
          </p>
          <p className="mt-2 text-sm leading-6 text-soft">
            الفاتورة هتتشال من القائمة ورقمها مش هيتعاد استخدامه، ومش هترجع تاني. الفواتير اللي عليها دفعات ما بتتحذفش.
          </p>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button onClick={() => setDelId(null)}>سيب الفاتورة زي ما هي</Button>
            <Button variant="outline" onClick={async () => {
              try { await api(`/api/invoices/${delId.id}`, { method: 'DELETE' }); toast('تم الحذف'); setDelId(null); load(); }
              catch (e: any) { toast(e.message, 'err'); }
            }}>أيوه، احذف الفاتورة</Button>
          </div>
        </Modal>
      )}
    </>
  );
}

/**
 * One invoice's payments: what was collected, and the form to collect the rest.
 * The amount defaults to the balance, and a cash payment can record what the
 * patient handed over so the change is on the receipt.
 */
function PaymentsModal({ invoice, onClose }: { invoice: any; onClose: () => void }) {
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState({ amount: '', method: 'CASH', tendered: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<any>(null);
  const { toast } = useToast();

  const load = useCallback(() => {
    api<any>(`/api/invoices/${invoice.id}/payments`).then(r => setRows(r.items ?? [])).catch(() => {});
  }, [invoice.id]);
  useEffect(() => {
    load();
    setForm(f => ({ ...f, amount: invoice.balanceMinor ? (invoice.balanceMinor / 100).toFixed(2) : '' }));
  }, [load, invoice.balanceMinor]);

  const amountMinor = readAmount(form.amount);
  const tenderedMinor = form.tendered ? readAmount(form.tendered) : { ok: true as const, minor: 0 };
  const change = amountMinor.ok && tenderedMinor.ok && tenderedMinor.minor > amountMinor.minor
    ? tenderedMinor.minor - amountMinor.minor : 0;

  const submit = async () => {
    if (!amountMinor.ok) return toast(amountMinor.error, 'err');
    setBusy(true);
    try {
      const res = await api<any>(`/api/invoices/${invoice.id}/payments`, {
        method: 'POST',
        body: {
          amountMinor: amountMinor.minor,
          method: form.method,
          tenderedMinor: form.method === 'CASH' && tenderedMinor.ok ? tenderedMinor.minor : null,
          note: form.note || null,
        },
      });
      setLast(res.payment);
      toast(`تم تسجيل ${fmtEGP(amountMinor.minor)} ✓`);
      setForm(f => ({ ...f, amount: '', tendered: '', note: '' }));
      load();
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  return (
    <Modal title={`دفعات فاتورة ${invoice.number}`} onClose={onClose} width={640}>
      {/* money can arrive before the decision is made — a payer or a patient may pay anyway —
          so the button stays open and the flow says what taking it now will mean */}
      {invoice.visitCancelledAt && !invoice.resolutionKind && (
        <div className="mb-3 rounded-lg bg-warn-fill px-3 py-2 text-[11.5px] leading-6 text-warn-ink">
          الزيارة اللي على الفاتورة دي اتلغت، والفاتورة مستنية قرار (إلغاء أو إشعار دائن).
          لو حصّلت دلوقتي، المبلغ هيتسجل عليها وهتحتاج إشعار دائن بعد كده — مش هيتشال لوحده.
        </div>
      )}
      <div className="grid grid-cols-3 gap-2 rounded-lg bg-canvas px-4 py-3 text-sm">
        <div><div className="text-[11px] text-soft">الإجمالي</div>
          <div className="font-mono font-bold">{fmtEGP(invoice.totalMinor)}</div></div>
        <div><div className="text-[11px] text-soft">المدفوع</div>
          <div className="font-mono font-bold text-ok-ink">{fmtEGP(invoice.paidMinor)}</div></div>
        <div><div className="text-[11px] text-soft">المتبقي</div>
          <div className="font-mono font-bold text-bad-ink">{fmtEGP(invoice.balanceMinor)}</div></div>
      </div>

      <div className="mt-3">
        {rows.length ? (
          <table className="w-full">
            <thead><tr>
              <th className="th">الإيصال</th><th className="th">التاريخ</th><th className="th">الطريقة</th>
              <th className="th">المبلغ</th><th className="th">الباقي</th><th className="th"></th>
            </tr></thead>
            <tbody>
              {rows.map(p => (
                <tr key={p.id} className={p.voidedAt ? 'opacity-50' : ''}>
                  <td className="td font-mono text-xs"><Ident>{p.receiptNumber}</Ident></td>
                  <td className="td font-mono text-xs"><DateText value={p.receivedAt} /></td>
                  <td className="td text-xs">{METHOD_LABEL[p.method] ?? p.method}</td>
                  <td className="td font-mono text-xs">{fmtEGP(p.amountMinor)}</td>
                  <td className="td font-mono text-xs">{p.changeMinor ? fmtEGP(p.changeMinor) : '—'}</td>
                  <td className="td whitespace-nowrap">
                    <a href={`/api/payments/${p.id}/receipt`} target="_blank" rel="noreferrer"
                      className="text-[11px] font-bold text-primary-600">إيصال</a>
                    {!p.voidedAt && (
                      <button className="ms-2 text-[11px] text-bad-ink" onClick={async () => {
                        try { await api(`/api/payments/${p.id}`, { method: 'DELETE', body: { reason: 'إلغاء من شاشة الدفعات' } }); load(); toast('تم إلغاء الدفعة'); }
                        catch (e: any) { toast(e.message, 'err'); }
                      }}>إلغاء</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <div className="py-4 text-center text-xs text-soft">لا دفعات بعد على هذه الفاتورة</div>}
      </div>

      {invoice.balanceMinor > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div>
              <label className="field-label">المبلغ (ج.م)</label>
              <input className="inp" dir="ltr" inputMode="decimal" value={form.amount}
                onChange={e => setForm({ ...form, amount: e.target.value })} />
            </div>
            <div>
              <label className="field-label">طريقة الدفع</label>
              <select className="inp" value={form.method} onChange={e => setForm({ ...form, method: e.target.value })}>
                {METHODS.map(m => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
              </select>
            </div>
            {form.method === 'CASH' && (
              <div>
                <label className="field-label">المستلم من المريض</label>
                <input className="inp" dir="ltr" inputMode="decimal" placeholder="اختياري" value={form.tendered}
                  onChange={e => setForm({ ...form, tendered: e.target.value })} />
              </div>
            )}
            <div>
              <label className="field-label">ملاحظة</label>
              <input className="inp" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} />
            </div>
          </div>
          {change > 0 && (
            <div className="mt-2 text-xs font-bold text-ok-ink">الباقي للمريض: {fmtEGP(change)}</div>
          )}
          <div className="mt-3 flex items-center justify-between">
            <div className="text-xs text-soft">
              {last && <>آخر إيصال: <b className="font-mono">{last.receiptNumber}</b>{' '}
                <a href={`/api/payments/${last.id}/receipt`} target="_blank" rel="noreferrer"
                  className="font-bold text-primary-600">طباعة</a></>}
            </div>
            <Button onClick={submit} disabled={busy}>{busy ? 'جاري التسجيل...' : 'تسجيل الدفعة'}</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/**
 * The drawer at the desk: what it started with, what it took in cash, and what it
 * should hold. The expected figure is the server's sum of the cash payments, not
 * something this screen works out, so the count is compared against the day
 * itself. Two counts are typed here — the holder's and the receiver's — and both
 * are kept.
 */
function DrawerCard() {
  const [board, setBoard] = useState<any>(null);
  const [float, setFloat] = useState('');
  const [counted, setCounted] = useState('');
  const [handover, setHandover] = useState('');
  const [note, setNote] = useState('');
  const [received, setReceived] = useState('');
  const [receiveNote, setReceiveNote] = useState('');
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const load = useCallback(() => {
    api('/api/cash').then(setBoard).catch(() => {});
  }, []);
  useEffect(load, [load]);

  const mine = board?.mine ?? null;
  // A shortage is money missing and a surplus is money that should not be there —
// both are wrong, in different ways, so they do not get the same colour. Neither
// is ever green: a drawer that does not match is never good news.
const diffTone = (minor: number | null | undefined) =>
  minor == null || minor === 0 ? '' : minor < 0 ? 'text-bad-ink' : 'text-warn-ink';

const closedToday = board?.myClosed ?? null;
  const myHand = board?.myHandover ?? null;

  const open = async () => {
    setBusy(true);
    try {
      const parsed = readAmount(float);
      const res = await api<any>('/api/cash/open', {
        method: 'POST',
        body: { openingFloatMinor: parsed.ok ? parsed.minor : 0 },
      });
      toast(res.alreadyOpen ? 'الدرج مفتوح بالفعل ✓' : 'اتفتح الدرج ✓');
      setFloat(''); load();
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  const close = async () => {
    const c = readAmount(counted);
    if (!c.ok) return toast('اكتب الجرد اللي عدّيته', 'err');
    setBusy(true);
    try {
      const res = await api<any>('/api/cash/close', {
        method: 'POST',
        body: { countedMinor: c.minor, note: note || null },
      });
      toast(res.awaitingReceiver ? 'سجلنا جردك — الدرج مستني عدّ المستلم' : 'الدرج اتقفل ✓');
      setCounted(''); setNote(''); load();
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  const receive = async () => {
    const amount = readAmount(received);
    if (!amount.ok) return toast('اكتب اللي عدّيته في إيدك', 'err');
    setBusy(true);
    try {
      const res = await api<any>('/api/cash/handover', {
        method: 'POST', body: { receivedMinor: amount.minor, note: receiveNote || null },
      });
      toast(`استلمت — ${fmtDrawerDiff(res.handover?.differenceMinor ?? 0)}`);
      setReceived(''); setReceiveNote(''); load();
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  return (
    <div className="card mb-4">
      <div className="card-head">
        <h3 className="font-bold">درج الكاشير — النهاردة</h3>
        {board?.day && <span className="text-xs text-soft"><DateText value={`${board.day}T00:00:00Z`} /></span>}
      </div>
      <div className="card-body">
        {!board ? <div className="text-sm text-soft">جاري التحميل...</div> : (board.awaiting ?? []).length > 0 ? (
          <>
            {(board.awaiting ?? []).map((a: any) => (
              <div key={a.pointId} className="mb-2 rounded-xl bg-warn-fill px-3 py-2 text-sm text-warn-ink">
                <b>{a.name}</b> عدّ <b className="font-mono">{fmtEGP(a.countedMinor ?? 0)}</b> ومستني المستلم يعدّ —
                الدرج مش بيتقفل غير لما الطرفين يعدّوا.
              </div>
            ))}
            <div className="mt-1 flex flex-wrap items-end gap-2">
              <div><label className="field-label">اللي عدّيته في إيدك</label>
                <input className="inp max-w-40" inputMode="decimal" value={received} onChange={e => setReceived(e.target.value)} /></div>
              <div><label className="field-label">ملاحظة</label>
                <input className="inp max-w-52" value={receiveNote} onChange={e => setReceiveNote(e.target.value)} /></div>
              <Button disabled={busy} onClick={receive}>استلمت الكاش</Button>
            </div>
          </>
        ) : mine && mine.status === 'awaiting_handover' ? (
          <div className="rounded-xl bg-warn-fill px-3 py-2 text-sm text-warn-ink">
            جردك <b className="font-mono">{fmtEGP(mine.countedMinor ?? 0)}</b> متسجل، والدرج مستني عدّ المستلم.
            مفيش قبض كاش لحد ما يتقفل.
          </div>
        ) : mine ? (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><div className="text-xs text-soft">عُهدة افتتاحية</div><div className="font-mono font-bold">{fmtEGP(mine.openingFloatMinor)}</div></div>
              <div><div className="text-xs text-soft">كاش متحصل</div><div className="font-mono font-bold text-ok-ink">{fmtEGP(mine.takenMinor)}</div></div>
              <div><div className="text-xs text-soft">المفروض في الدرج</div><div className="font-mono font-bold">{fmtEGP(mine.expectedMinor)}</div></div>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-4">
              <div><label className="field-label">الجرد (اللي عدّيته)</label>
                <input className="inp" inputMode="decimal" value={counted} onChange={e => setCounted(e.target.value)} /></div>
              <div><label className="field-label">ملاحظة</label>
                <input className="inp" value={note} onChange={e => setNote(e.target.value)} /></div>
              <div className="flex items-end"><Button variant="outline" disabled={busy} onClick={close}>اقفل الدرج</Button></div>
            </div>
            <div className="mt-2 text-xs text-soft">
              الكاش مش بيتقبض من غير درج مفتوح، والمفروض محسوب من الدفعات مش مكتوب بإيدك. عدّك لوحده مش بيقفل الدرج —
              المستلم بيعدّ هو كمان على شاشته، والفرق بيتسجل زي ما هو.
            </div>
          </>
        ) : (
          <>
            <div className="text-sm text-soft">
              {myHand
                ? `${myHand.amGiver ? 'سلّمت الدرج' : 'استلمت الدرج'} — ${myHand.amGiver ? 'انت عدّيت' : 'اللي سلّم عدّ'} ${fmtEGP(myHand.amGiver ? myHand.givenMinor : myHand.givenMinor)}، ${myHand.amGiver ? 'والمستلم عدّ' : 'وانت عدّيت'} ${fmtEGP(myHand.receivedMinor)} — ${fmtDrawerDiff(myHand.differenceMinor)}.`
                : closedToday
                ? `الدرج اتقفل النهاردة بجرد ${fmtEGP(closedToday.countedMinor ?? 0)} — ${fmtDrawerDiff(closedToday.differenceMinor)} عن المفروض.`
                : 'مفيش درج مفتوح — الكاش مش هيتقبض غير لما تفتحه بالعُهدة اللي بدأت بيها.'}
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <div><label className="field-label">العُهدة الافتتاحية</label>
                <input className="inp max-w-40" inputMode="decimal" value={float} onChange={e => setFloat(e.target.value)}
                  placeholder={board?.lastReceivedMinor != null ? String(board.lastReceivedMinor / 100) : '0.00'} /></div>
              <Button disabled={busy || !!closedToday} onClick={open}>افتح الدرج</Button>
              {board?.lastReceivedMinor != null && (
                <span className="text-xs text-soft">
                  سايبه فاضي؟ الدرج هيفتح على آخر استلام {fmtEGP(board.lastReceivedMinor)}.
                </span>
              )}
            </div>
          </>
        )}
        {/* a grid of dashes teaches the operator that the grid means nothing;
            with no drawer opened the card says it once and offers the action */}
        {(board?.points ?? []).some((p: any) => p.status !== 'none') ? (
          <div className="mt-4 overflow-x-auto">
            <table className="table text-sm">
              <thead><tr><th>نقطة الكاش</th><th>الحالة</th><th className="hidden sm:table-cell">افتتاحي</th><th className="hidden sm:table-cell">متحصل</th><th className="hidden sm:table-cell">المفروض</th><th>الجرد</th><th>فرق الجرد</th><th className="hidden sm:table-cell">فرق التسليم</th></tr></thead>
              <tbody>
                {(board.points ?? []).map((p: any) => (
                  <tr key={p.pointId ?? p.name}>
                    <td>{p.name}</td>
                    <td>
                      {/* a chip, not a word in the next column: «درج الكاشير» +
                          «مافتحش النهاردة» read as one sentence otherwise */}
                      {p.status === 'open'
                        ? <Badge tone="green" shape="outline">مفتوح</Badge>
                        : p.status === 'awaiting_handover'
                          ? <Badge tone="amber" shape="outline">مستني المستلم</Badge>
                          : p.status === 'closed'
                            ? <Badge tone="gray" shape="pill">✓ مقفول</Badge>
                            : <Badge tone="gray" shape="text">مافتحش النهاردة</Badge>}
                    </td>
                    <td className="hidden font-mono sm:table-cell">{p.status === 'none' ? '—' : fmtEGP(p.openingFloatMinor ?? 0)}</td>
                    <td className="hidden font-mono sm:table-cell">{p.status === 'none' ? '—' : fmtEGP(p.takenMinor ?? 0)}</td>
                    <td className="hidden font-mono sm:table-cell">{p.status === 'none' ? '—' : fmtEGP(p.expectedMinor ?? 0)}</td>
                    <td className="font-mono">{p.countedMinor == null ? '—' : fmtEGP(p.countedMinor)}</td>
                    <td className={`font-mono ${diffTone(p.countedMinor == null ? null : p.countedMinor - p.expectedMinor)}`}>
                      {p.countedMinor == null ? '—' : fmtDrawerDiff(p.countedMinor - p.expectedMinor)}
                      {/* on a phone the handover difference rides under the count
                          difference instead of its own column */}
                      <div className={`mt-0.5 text-[11px] sm:hidden ${diffTone(board.handoverDiffs?.[p.pointId] ?? null)}`}>
                        {board.handoverDiffs?.[p.pointId] != null ? `تسليم: ${fmtDrawerDiff(board.handoverDiffs[p.pointId])}` : ''}
                      </div>
                    </td>
                    <td className={`hidden font-mono sm:table-cell ${diffTone(board.handoverDiffs?.[p.pointId] ?? null)}`}>
                      {p.status === 'awaiting_handover' ? 'مستني عدّ المستلم'
                        : board.handoverDiffs?.[p.pointId] != null ? fmtDrawerDiff(board.handoverDiffs[p.pointId])
                        : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </div>
  );
}
