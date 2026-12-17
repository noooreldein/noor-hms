'use client';
/**
 * The desk's bill.
 *
 * A receptionist opens this at the start of a shift and closes it at the end: the invoices still
 * owed, the balance on each, one button to take money, and the day's takings by method so the
 * drawer can be handed over. It shows what was ordered and what it costs — never what a result
 * said, because a bill has no business knowing that.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ref } from '@/components/Ref';
import { api } from '@/lib/client';
import { DateField } from '@/components/ui/DateField';
import { Modal } from '@/components/ui/Modal';
import { arabicCount, COUNTS } from '@/lib/arabic-count';
import { PersonName } from '@/components/PersonName';
import { amountRun } from '@/lib/money';

interface Invoice {
  id: string;
  number: string;
  patient: { id: string; name: string; phone: string };
  order: { id: string; reportNo: number | null; priority: string; orderedAt: string; tests: number };
  totalMinor: number;
  patientShareMinor: number;
  payerShareMinor: number;
  payerName: string | null;
  paidMinor: number;
  balanceMinor: number;
  issuedAt: string;
}

interface Detail extends Invoice {
  status: string;
  subtotalMinor: number;
  discountMinor: number;
  discountReason: string | null;
  discountByName: string | null;
  order: Invoice['order'] & {
    homeCollection: boolean;
    homeFeeMinor: number;
    lines: { id: string; priceMinor: number; nameArSnapshot: string | null; unitSnapshot: string | null }[];
  };
  payments: { id: string; receiptNo: string; amountMinor: number; method: string; methodLabel: string; receivedAt: string; receivedByName: string | null }[];
}

interface Shift {
  byMethod: { method: string; label: string; count: number; totalMinor: number }[];
  totalMinor: number;
  receipts: number;
  outstandingMinor: number;
  openInvoices: number;
}

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/** The lab's numeral setting decides every digit on this screen, money and time alike. */
function digits(text: string, style: string): string {
  if (style !== 'ARABIC_INDIC') return text;
  return text.replace(/[0-9]/g, d => ARABIC_DIGITS[Number(d)]);
}

/**
 * Whole pounds on screen, two decimals on paper.
 *
 * A desk reads «250 ج.م»; a receipt a patient keeps prints «250.00 ج.م», because a money document
 * with an implied decimal point invites an argument at the counter. One rule, written down, rather
 * than whichever format a screen happened to use.
 */
// every amount on this screen comes from the one formatter: it used to round to whole pounds here,
// so a balance of 735.50 printed «736 ج.م» while the receipt printed «735.50 ج.م»
const egp = (minor: number, style = 'LATIN') => amountRun(minor, style);
const time = (iso: string, style = 'LATIN') =>
  digits(new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), style);

export default function LabBillingPage() {
  const [rows, setRows] = useState<Invoice[] | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Detail | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('CASH');
  const [note, setNote] = useState('');
  const [shift, setShift] = useState<Shift | null>(null);
  const [day, setDay] = useState(() => new Date().toISOString().slice(0, 10));
  const [numeralStyle, setNumeralStyle] = useState('LATIN');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // what was just collected, so the receipt can be printed before the patient walks away
  const [justPaid, setJustPaid] = useState<{ paymentId: string; receiptNo: string; amountMinor: number } | null>(null);
  const [discount, setDiscount] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [discounting, setDiscounting] = useState(false);

  const load = useCallback(() => {
    api(`/api/lab/invoices${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`)
      .then((res: any) => {
        setRows(res?.invoices ?? []);
        setNumeralStyle(res?.numeralStyle ?? 'LATIN');
      })
      .catch(() => setRows([]));
  }, [q]);

  const loadShift = useCallback(() => {
    const from = new Date(`${day}T00:00:00`).toISOString();
    const to = new Date(new Date(`${day}T00:00:00`).getTime() + 24 * 3600 * 1000).toISOString();
    api(`/api/lab/billing/shift?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)
      .then((res: any) => setShift(res?.shift ?? null))
      .catch(() => setShift(null));
  }, [day]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadShift(); }, [loadShift]);

  async function openInvoice(id: string) {
    setError('');
    try {
      const res = await api<any>(`/api/lab/invoices/${id}`);
      setOpen(res.invoice);
      setAmount(String((res.invoice.balanceMinor ?? 0) / 100));
      setMethod('CASH');
      setNote('');
    } catch (e: any) {
      setError(e?.message ?? 'تعذر فتح الفاتورة');
    }
  }

  async function pay() {
    if (!open) return;
    setBusy(true);
    setError('');
    try {
      const res = await api<any>(`/api/lab/invoices/${open.id}/payments`, {
        method: 'POST',
        body: { amountMinor: Math.round(Number(amount) * 100), method, note: note || null },
      });
      setJustPaid({
        paymentId: res.payment.id,
        receiptNo: res.payment.receiptNo,
        amountMinor: res.payment.amountMinor,
      });
      setOpen(null);
      load();
      loadShift();
    } catch (e: any) {
      setError(e?.message ?? 'تعذر تسجيل الدفعة');
    } finally {
      setBusy(false);
    }
  }

  async function applyBillDiscount() {
    if (!open) return;
    setDiscounting(true);
    setError('');
    try {
      const res = await api<any>(`/api/lab/invoices/${open.id}/discount`, {
        method: 'POST',
        body: { amountMinor: Math.round(Number(discount) * 100), reason: discountReason },
      });
      setOpen(res.invoice);
      setDiscount('');
      setDiscountReason('');
      load();
      loadShift();
    } catch (e: any) {
      setError(e?.message ?? 'تعذر إضافة الخصم');
    } finally {
      setDiscounting(false);
    }
  }

  const totals = useMemo(() => (rows ?? []).reduce((sum, r) => sum + r.balanceMinor, 0), [rows]);
  const money = (minor: number) => egp(minor, numeralStyle);
  const at = (iso: string) => time(iso, numeralStyle);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold">الفواتير</h1>
        <div className="flex items-center gap-2">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="رقم الفاتورة أو اسم المريض أو رقم التقرير"
            className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm sm:w-[22rem]" />
        </div>
      </div>

      {error && <div className="mb-3 rounded-xl bg-bad-fill px-3 py-2 text-xs font-bold text-bad-ink">{error}</div>}

      <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
        <div className="rounded-2xl border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <div className="text-sm font-extrabold">مستحق على المرضى</div>
            <div className="font-mono text-sm font-extrabold text-ink">{money(totals)}</div>
          </div>
          {rows === null && <div className="px-3 py-6 text-center text-xs text-soft">بيحمّل…</div>}
          {rows && !rows.length && <div className="px-3 py-10 text-center text-sm text-soft">لا توجد فواتير مفتوحة</div>}
          {!!rows?.length && (
            <div className="divide-y divide-line">
              {rows.map(r => (
                <button key={r.id} onClick={() => openInvoice(r.id)}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-right hover:bg-primary-50">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-ink"><PersonName name={r.patient.name} /></div>
                    <div className="text-[11px] text-soft">
                      <Ref value={r.number} className="font-mono" />
                      {' · '}تقرير <span className="font-mono">{r.order.reportNo}</span>
                      {' · '}{arabicCount(r.order.tests, COUNTS.test)}
                      {' · '}{at(r.issuedAt)}
                      {r.payerName ? ` · على ${r.payerName}` : ''}
                    </div>
                  </div>
                  <div className="shrink-0 text-left">
                    {/* the figure at the edge of an RTL row has no label of its own: it says
                        «الباقي 55 من 95» so nobody has to guess which number it is */}
                    <div className="text-[10px] text-soft">الباقي</div>
                    <div className="font-mono text-sm font-extrabold text-ink">{money(r.balanceMinor)}</div>
                    <div className="font-mono text-[10px] text-soft">من {money(r.patientShareMinor)}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-line bg-surface p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-sm font-extrabold">تقفيل اليوم</div>
            {/* the field shows dd/mm/yyyy in full: a clipped year is a field nobody can trust */}
            <div className="w-40"><DateField value={day} onChange={setDay} /></div>
          </div>
          {!shift && <div className="py-6 text-center text-xs text-soft">بيحمّل…</div>}
          {shift && (
            <>
              <div className="mb-2 rounded-xl bg-primary-50 px-3 py-2">
                <div className="text-[11px] text-soft">المحصّل</div>
                <div className="font-mono text-lg font-extrabold text-ink">{money(shift.totalMinor)}</div>
                <div className="text-[11px] text-soft">{arabicCount(shift.receipts, COUNTS.receipt)}</div>
              </div>
              <div className="divide-y divide-line">
                {shift.byMethod.map(m => (
                  <div key={m.method} className="flex items-center justify-between py-1.5 text-xs">
                    <span className="text-soft">{m.label} <span className="text-[10px]">· {arabicCount(m.count, COUNTS.receipt)}</span></span>
                    <span className="font-mono font-bold text-ink">{money(m.totalMinor)}</span>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-line pt-2 text-xs">
                <span className="text-soft">غير مسدد على {arabicCount(shift.openInvoices, COUNTS.invoice)}</span>
                <span className="font-mono font-bold text-ink">{money(shift.outstandingMinor)}</span>
              </div>
            </>
          )}
        </div>
      </div>

      {justPaid && (
        <div className="fixed bottom-4 start-4 z-40 flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-float">
          <div className="text-xs">
            <div className="font-bold text-ink">تم التحصيل {money(justPaid.amountMinor)}</div>
            <div className="text-soft"><Ref value={justPaid.receiptNo} /></div>
          </div>
          <a href={`/dashboard/lab/receipt/${justPaid.paymentId}`} target="_blank" rel="noreferrer"
            className="rounded-xl bg-primary-600 px-3 py-2 text-xs font-extrabold text-primary-ink">اطبع الإيصال</a>
          <button onClick={() => setJustPaid(null)} className="text-xs font-bold text-soft">تم</button>
        </div>
      )}

      {open && (
        <Modal
          title={`${open.patient.name} — ${open.number}`}
          onClose={() => setOpen(null)}
          width={560}
        >
            <div className="mb-2 text-[11px] text-soft">
              تقرير <span className="font-mono">{open.order.reportNo}</span>
              {' · '}{open.status === 'PAID' ? 'مدفوعة' : open.status === 'VOID' ? 'ملغية' : 'مفتوحة'}
            </div>

            <div className="mb-2 divide-y divide-line rounded-xl border border-line">
              {open.order.lines.map(l => (
                <div key={l.id} className="flex items-center justify-between px-3 py-1.5 text-xs">
                  <span className="text-ink">{l.nameArSnapshot ?? '—'}</span>
                  <span className="font-mono text-soft">{money(l.priceMinor)}</span>
                </div>
              ))}
              {open.order.homeFeeMinor > 0 && (
                <div className="flex items-center justify-between px-3 py-1.5 text-xs">
                  <span className="text-ink">زيارة منزل</span>
                  <span className="font-mono text-soft">{money(open.order.homeFeeMinor)}</span>
                </div>
              )}
              <div className="flex items-center justify-between px-3 py-1.5 text-sm">
                <span className="font-bold text-ink">الإجمالي</span>
                <span className="font-mono font-extrabold text-ink">{money(open.totalMinor)}</span>
              </div>
            </div>

            {open.discountMinor > 0 && (
              <div className="mb-2 flex items-center justify-between rounded-xl border border-line px-3 py-2 text-xs">
                <span className="text-soft">خصم{open.discountReason ? ` — ${open.discountReason}` : ''}{open.discountByName ? ` (${open.discountByName})` : ''}</span>
                <span className="font-mono font-bold text-ink">{money(open.discountMinor)}</span>
              </div>
            )}

            <div className="mb-2 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-line px-3 py-2">
                <div className="text-[10px] text-soft">على المريض</div>
                <div className="font-mono font-bold text-ink">{money(open.patientShareMinor)}</div>
              </div>
              <div className="rounded-xl border border-line px-3 py-2">
                <div className="text-[10px] text-soft">{open.payerName ? `على ${open.payerName}` : 'جهة دافعة'}</div>
                <div className="font-mono font-bold text-ink">{money(open.payerShareMinor)}</div>
              </div>
            </div>

            {!!open.payments.length && (
              <div className="mb-2 divide-y divide-line rounded-xl border border-line">
                {open.payments.map(p => (
                  <div key={p.id} className="flex items-center justify-between px-3 py-1.5 text-[11px]">
                    <span className="text-soft">
                      <a href={`/dashboard/lab/receipt/${p.id}`} target="_blank" rel="noreferrer" className="font-mono underline" dir="ltr">{p.receiptNo}</a> · {p.methodLabel} · {at(p.receivedAt)}
                    </span>
                    <span className="font-mono font-bold text-ink">{money(p.amountMinor)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="text-soft">الباقي</span>
              <span className="font-mono text-base font-extrabold text-ink">{money(open.balanceMinor)}</span>
            </div>

            {open.status === 'OPEN' && open.payments.length === 0 && (
              <div className="mb-2 grid gap-2 rounded-xl border border-dashed border-line p-2">
                <div className="text-[11px] font-bold text-soft">خصم على الفاتورة (قبل التحصيل)</div>
                <div className="flex gap-2">
                  <input value={discount} onChange={e => setDiscount(e.target.value)} dir="ltr" inputMode="decimal" placeholder="0"
                    className="w-24 rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
                  <input value={discountReason} onChange={e => setDiscountReason(e.target.value)} placeholder="السبب — إحالة، عرض، موظف"
                    className="min-w-0 flex-1 rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
                  <button onClick={applyBillDiscount} disabled={discounting}
                    className="rounded-xl border border-line px-3 py-2 text-xs font-bold text-ink disabled:opacity-50">
                    {discounting ? '…' : 'طبّق'}
                  </button>
                </div>
              </div>
            )}

            {open.status === 'OPEN' && open.balanceMinor > 0 && (
              <div className="grid gap-2">
                <div className="flex gap-2">
                  <input value={amount} onChange={e => setAmount(e.target.value)} dir="ltr" inputMode="decimal"
                    className="min-w-0 flex-1 rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
                  <div className="flex gap-1">
                    {[['CASH', 'نقدي'], ['CARD', 'بطاقة'], ['TRANSFER', 'تحويل']].map(([m, label]) => (
                      <button key={m} onClick={() => setMethod(m)}
                        className={`rounded-xl px-3 py-2 text-xs font-bold ${method === m ? 'bg-primary-600 text-primary-ink' : 'border border-line text-soft'}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <input value={note} onChange={e => setNote(e.target.value)} placeholder="ملاحظة (اختياري)"
                  className="rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
                <button onClick={pay} disabled={busy}
                  className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-extrabold text-primary-ink disabled:opacity-50">
                  {busy ? 'بيتسجل…' : `اقبض ${money(Math.round(Number(amount) * 100) || 0)}`}
                </button>
              </div>
            )}
        </Modal>
      )}
    </div>
  );
}
