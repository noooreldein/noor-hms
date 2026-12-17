'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ico } from '@/components/ui/Icon';
import { api, listOf } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Table } from '@/components/ui/Table';
import { Badge } from '@/components/ui/Badge';
import { SearchBox } from '@/components/ui/SearchBox';
import { StatCard } from '@/components/ui/StatCard';
import { DateField } from '@/components/ui/DateField';
import { useToast } from '@/components/ui/Toast';
import { fmtEGP } from '@/lib/money';
import { fmtDate, fmtDateTime, fmtInt } from '@/lib/format';
import { DateText } from '@/components/Unit';

const empty = { name: '', category: '', price: '', stock: 0, minStock: 5, expiryDate: '' };

const REASONS: { value: string; label: string }[] = [
  { value: 'PURCHASE', label: 'استلام من المورد' },
  { value: 'ADJUSTMENT', label: 'تسوية بعد الجرد' },
  { value: 'RETURN', label: 'مرتجع من مريض' },
  { value: 'EXPIRED', label: 'تلف — انتهاء صلاحية' },
  { value: 'DAMAGE', label: 'تلف — كسر أو تلف' },
];

const REASON_LABEL: Record<string, string> = {
  PURCHASE: 'استلام', DISPENSE: 'صرف', RETURN: 'مرتجع',
  ADJUSTMENT: 'تسوية', EXPIRED: 'انتهاء صلاحية', DAMAGE: 'تلف',
};

export default function PharmacyPage() {
  const [rows, setRows] = useState<any[]>([]);
  /** The shelf figures, computed by the API over every matching medicine rather than the page. */
  const [summary, setSummary] = useState<any>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'low' | 'expiring' | 'expired'>('all');
  const [form, setForm] = useState<any>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const [receive, setReceive] = useState<any>(null);
  const [moveFor, setMoveFor] = useState<any>(null);
  const [dispensing, setDispensing] = useState<any>(null);
  const [dispenses, setDispenses] = useState<any[]>([]);
  const [voidId, setVoidId] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const { toast } = useToast();

  const load = useCallback(() => {
    const query = new URLSearchParams({ q });
    if (filter !== 'all') query.set('filter', filter);
    api<any>(`/api/medicines?${query}`)
      .then(r => { setRows(Array.isArray(r) ? r : r.items ?? []); setSummary(r?.summary ?? null); setTotal(r?.total ?? null); })
      .catch(e => toast(e.message, 'err'));
    api<any>('/api/dispenses?pageSize=25')
      .then(r => setDispenses(Array.isArray(r) ? r : r.items ?? []))
      .catch(() => {});
  }, [q, filter, toast]);
  useEffect(load, [load]);

  const save = async () => {
    try {
      const body: any = {
        name: form.name, category: form.category, price: form.price,
        minStock: form.minStock, expiryDate: form.expiryDate || null,
      };
      if (form.id) {
        await api(`/api/medicines/${form.id}`, { method: 'PATCH', body });
      } else {
        await api('/api/medicines', { method: 'POST', body: { ...body, stock: form.stock } });
      }
      toast('تم الحفظ ✓'); setForm(null); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const low = rows.filter(m => m.low);
  const expiring = rows.filter(m => m.expiryState === 'expiring');
  const expired = rows.filter(m => m.expiryState === 'expired');
  // the shelf figures come from the API over the whole matching set; the row lists above are only
  // what is on screen, and are used for the row badges, not for the totals
  const shelf = (summary as any) ?? {
    inventoryValueMinor: rows.reduce((sum, m) => sum + m.stock * m.priceMinor, 0),
    lowCount: low.length, expiringCount: expiring.length, expiredCount: expired.length,
  };
  const value = rows.reduce((s, m) => s + m.stock * m.priceMinor, 0);

  // colour marks a problem and nothing else: a healthy count is plain ink, so
  // amber and red still mean something when they appear
  const stockBadge = (m: any) =>
    m.stock === 0 ? <Badge tone="red">نفد من المخزون</Badge>
      : m.low ? <Badge tone="amber">أعد الطلب ({fmtInt(m.stock)})</Badge>
      : <span className="font-mono text-xs text-soft">{fmtInt(m.stock)}</span>;

  const expiryBadge = (m: any) => {
    if (m.expiryState === 'none' || !m.expiryDate) return <span className="text-xs text-soft">—</span>;
    const date = fmtDate(m.expiryDate);
    if (m.expiryState === 'expired') return <Badge tone="red">منتهي {date}</Badge>;
    if (m.expiryState === 'expiring') return <Badge tone="amber">ينتهي {date}</Badge>;
    return <span className="text-xs text-soft">{date}</span>;
  };

  const filters: { key: typeof filter; label: string }[] = [
    { key: 'all', label: 'الكل' },
    { key: 'low', label: 'تحت حد الطلب' },
    { key: 'expiring', label: 'قرب الانتهاء' },
    { key: 'expired', label: 'منتهي الصلاحية' },
  ];

  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:gap-4 min-[1360px]:grid-cols-5">
        <StatCard compact label="أدوية مسجلة" value={total ?? rows.length} />
        <StatCard compact label="قيمة المخزون" value={shelf.inventoryValueMinor} format="money" />
        <StatCard compact label="تحت حد الطلب" value={shelf.lowCount} tone={shelf.lowCount ? 'text-warn-ink' : 'text-ink'} />
        {/* the two expiry figures are separate because they ask for different things: one is
            «do not dispense this», the other «order more of this», and they share neither a
            number nor a colour */}
        <StatCard compact label="منتهي الصلاحية" value={shelf.expiredCount ?? 0} tone={shelf.expiredCount ? 'text-bad-ink' : 'text-ink'} />
        <StatCard compact label="قرب الانتهاء" value={shelf.expiringCount} tone={shelf.expiringCount ? 'text-warn-ink' : 'text-ink'} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-extrabold">الصيدلية</h1>
        <div className="grow" />
        <SearchBox value={q} onChange={setQ} placeholder="بحث بالاسم أو التصنيف..." />
        <Button variant="outline" onClick={() => setDispensing({ patientId: '', prescriptionId: '', lines: [{ medicineId: '', qty: 1 }] })}>صرف دواء</Button>
        <Button onClick={() => setForm(empty)}>+ دواء جديد</Button>
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {filters.map(f => (
          <button key={f.key} onClick={() => setFilter(f.key)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${filter === f.key ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-transparent bg-canvas text-soft'}`}>
            {f.label}
          </button>
        ))}
      </div>

      <div className="card card-body p-0">
        <Table cols={['الدواء', 'التصنيف', 'السعر', 'المخزون', 'الصلاحية', 'حد الطلب', '']} rows={rows}
          empty="لا أدوية في هذا العرض"
          headClasses={['', 'hidden sm:table-cell', '', '', 'hidden sm:table-cell', 'hidden sm:table-cell', '']}
          render={m => [
            <td key="n" className="td !px-1.5 text-xs font-semibold sm:!px-3 sm:text-sm">{m.name}</td>,
            <td key="c" className="td hidden sm:table-cell"><Badge tone="primary">{m.category}</Badge></td>,
            <td key="p" className="td whitespace-nowrap !px-1.5 font-mono text-[11px] sm:!px-3 sm:text-xs">{fmtEGP(m.priceMinor)}</td>,
            // the stock number is what the shelf is checked against: it never
            // leaves the row on a phone, and never sits where a column edge can
            // cut a digit off it
            <td key="s" className="td whitespace-nowrap !px-1.5 sm:!px-3">{stockBadge(m)}</td>,
            <td key="e" className="td hidden whitespace-nowrap sm:table-cell">{expiryBadge(m)}</td>,
            <td key="m" className="td hidden text-soft sm:table-cell">{fmtInt(m.minStock)}</td>,
            <td key="a" className="td !px-1.5 sm:!px-3">
              <div className="hidden items-center justify-end gap-1.5 whitespace-nowrap sm:flex">
                <Button size="sm" variant="outline" onClick={() => setReceive({ id: m.id, name: m.name, stock: m.stock, reason: 'PURCHASE', qty: '', note: '', expiryDate: '' })}>استلام</Button>
                <Button size="sm" variant="outline" onClick={() => setMoveFor(m)}>الحركة</Button>
                <Button size="sm" variant="outline" onClick={() => setForm({
                  id: m.id, name: m.name, category: m.category,
                  price: (m.priceMinor / 100).toFixed(2), minStock: m.minStock,
                  expiryDate: m.expiryDate ? String(m.expiryDate).slice(0, 10) : '',
                })}>تعديل</Button>
                {/* a filled destructive button on every row makes deleting the
                    loudest action on a stock list; it goes behind ⋯ like the
                    invoice table's does */}
                <div className="relative">
                  <button aria-label="إجراءات أكتر" onClick={() => setMenuFor(menuFor === m.id ? null : m.id)}
                    className="rounded-lg border border-line bg-surface px-2.5 py-1 text-sm leading-6 text-soft"><Ico name="more" className="h-4 w-4" /></button>
                  {menuFor === m.id && (<>
                    <div className="fixed inset-0 z-40" onClick={() => setMenuFor(null)} />
                    <div className="absolute end-0 top-full z-50 mt-1 w-36 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-float">
                      <button className="block w-full px-3 py-2 text-start text-xs text-bad-ink hover:bg-bad-fill" onClick={() => { setMenuFor(null); setDelId(m.id); }}>حذف الدواء</button>
                    </div>
                  </>)}
                </div>
              </div>
              {/* on a phone the row is the shelf check — name, price, stock — and
                  every action lives behind one trigger, so nothing can push the
                  stock number off the edge and cut a digit off it */}
              <div className="flex items-center justify-end sm:hidden">
                <div className="relative">
                  <button aria-label="إجراءات أكتر" onClick={() => setMenuFor(menuFor === m.id ? null : m.id)}
                    className="rounded-lg border border-line bg-surface px-2.5 py-1 text-sm leading-6 text-soft"><Ico name="more" className="h-4 w-4" /></button>
                  {menuFor === m.id && (<>
                    <div className="fixed inset-0 z-40" onClick={() => setMenuFor(null)} />
                    <div className="absolute end-0 top-full z-50 mt-1 w-32 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-lg">
                      <button className="block w-full px-3 py-2 text-start text-xs hover:bg-canvas" onClick={() => { setMenuFor(null); setReceive({ id: m.id, name: m.name, stock: m.stock, reason: 'PURCHASE', qty: '', note: '', expiryDate: '' }); }}>استلام</button>
                      <button className="block w-full px-3 py-2 text-start text-xs hover:bg-canvas" onClick={() => { setMenuFor(null); setMoveFor(m); }}>الحركة</button>
                      <button className="block w-full px-3 py-2 text-start text-xs hover:bg-canvas" onClick={() => { setMenuFor(null); setForm({
                        id: m.id, name: m.name, category: m.category,
                        price: (m.priceMinor / 100).toFixed(2), minStock: m.minStock,
                        expiryDate: m.expiryDate ? String(m.expiryDate).slice(0, 10) : '',
                      }); }}>تعديل</button>
                      <button className="block w-full px-3 py-2 text-start text-xs text-bad-ink hover:bg-bad-fill" onClick={() => { setMenuFor(null); setDelId(m.id); }}>حذف</button>
                    </div>
                  </>)}
                </div>
              </div>
            </td>,
          ]} />
      </div>

      <div className="card mt-5">
        <div className="card-head">
          <h3 className="font-bold">آخر عمليات الصرف</h3>
          <span className="text-xs text-soft">كل صرف بيخصم من المخزون وبيتسجل في حركته</span>
        </div>
        <div className="card-body p-0">
          <Table cols={['التاريخ', 'المريض', 'الطبيب', 'التشخيص', 'الأصناف', 'الإجمالي', 'الحالة', '']} rows={dispenses}
            empty="لا عمليات صرف بعد"
            headClasses={['hidden sm:table-cell', '', 'hidden sm:table-cell', 'hidden sm:table-cell', 'hidden sm:table-cell', '', '', '']}
            render={(d: any) => [
              <td key="d" className="td hidden whitespace-nowrap text-xs sm:table-cell"><DateText value={d.createdAt} time /></td>,
              <td key="p" className="td font-semibold">{d.patient}</td>,
              <td key="dr" className="td hidden text-xs text-soft sm:table-cell">{d.doctor ?? '—'}</td>,
              <td key="dx" className="td hidden text-xs text-soft sm:table-cell">{d.diagnosis ?? '—'}</td>,
              <td key="l" className="td hidden text-xs sm:table-cell">
                {d.lines.map((l: any) => `${l.name} ×${l.qty}`).join(' · ')}
              </td>,
              <td key="t" className="td whitespace-nowrap font-mono text-xs font-bold">{fmtEGP(d.totalMinor)}</td>,
              <td key="s" className="td">{d.voidedAt ? <Badge tone="red">ملغي</Badge> : <Badge tone="gray">تم</Badge>}</td>,
              <td key="a" className="td whitespace-nowrap">
                {/* one action, so the phone gets the trigger rather than a label
                    that pushes the table 13px past its wrapper */}
                {!d.voidedAt && (<>
                  <span className="hidden sm:inline"><Button size="sm" variant="danger" onClick={() => setVoidId(d.id)}>إلغاء الصرف</Button></span>
                  <button aria-label="إلغاء الصرف" onClick={() => setVoidId(d.id)}
                    className="rounded-lg border border-line bg-surface px-2.5 py-1 text-sm leading-6 text-soft sm:hidden"><Ico name="more" className="h-4 w-4" /></button>
                </>)}
              </td>,
            ]} />
        </div>
      </div>

      {form && (
        <Modal title={form.id ? 'تعديل دواء' : 'دواء جديد'} onClose={() => setForm(null)}>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2"><label className="field-label">اسم الدواء *</label>
              <input className="inp" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
            <div><label className="field-label">التصنيف</label>
              <input className="inp" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} /></div>
            <div><label className="field-label">السعر</label>
              <input className="inp" dir="ltr" inputMode="decimal" placeholder="0.00" value={form.price}
                onChange={e => setForm({ ...form, price: e.target.value })} /></div>
            {!form.id && (
              <div><label className="field-label">الرصيد الافتتاحي</label>
                <input className="inp" type="number" value={form.stock}
                  onChange={e => setForm({ ...form, stock: Number(e.target.value) })} /></div>
            )}
            <div><label className="field-label">حد إعادة الطلب</label>
              <input className="inp" type="number" value={form.minStock}
                onChange={e => setForm({ ...form, minStock: Number(e.target.value) })} /></div>
            <div className={form.id ? '' : 'col-span-2'}>
              <label className="field-label">تاريخ انتهاء الصلاحية</label>
              <DateField value={form.expiryDate} onChange={iso => setForm({ ...form, expiryDate: iso })} />
            </div>
            {form.id && (
              <div className="col-span-2 text-xs text-soft">
                المخزون الحالي {fmtInt(rows.find(r => r.id === form.id)?.stock ?? 0)} — بيتحرك من زر «استلام» أو من الصرف.
              </div>
            )}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setForm(null)}>إلغاء</Button>
            <Button onClick={save}>حفظ</Button>
          </div>
        </Modal>
      )}

      {receive && (
        <Modal title={`حركة مخزون — ${receive.name}`} onClose={() => setReceive(null)} width={440}>
          <div className="grid gap-3">
            <div className="text-xs text-soft">المخزون الحالي: {fmtInt(receive.stock)}</div>
            <div><label className="field-label">السبب</label>
              <select className="inp" value={receive.reason} onChange={e => setReceive({ ...receive, reason: e.target.value })}>
                {REASONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select></div>
            <div><label className="field-label">الكمية {receive.reason === 'ADJUSTMENT' ? '(سالب للخصم)' : ''}</label>
              <input className="inp" dir="ltr" inputMode="numeric" value={receive.qty}
                onChange={e => setReceive({ ...receive, qty: e.target.value })} /></div>
            {receive.reason === 'PURCHASE' && (
              <div><label className="field-label">تاريخ الصلاحية على العلبة</label>
                <DateField value={receive.expiryDate} onChange={iso => setReceive({ ...receive, expiryDate: iso })} />
                <div className="mt-1 text-xs text-soft">
                  إذا كانت على الرف علب منتهية، تُشطب أولاً ويُسجل شطبها — العلب المنتهية لا تُحتسب مع الدفعة الجديدة.
                </div></div>
            )}
            <div><label className="field-label">ملاحظة</label>
              <input className="inp" value={receive.note} onChange={e => setReceive({ ...receive, note: e.target.value })} /></div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReceive(null)}>إلغاء</Button>
            <Button onClick={async () => {
              try {
                const res = await api<any>(`/api/medicines/${receive.id}/stock`, {
                  method: 'POST',
                  body: { reason: receive.reason, qty: receive.qty, note: receive.note, expiryDate: receive.expiryDate || undefined },
                });
                toast(res.writtenOff
                  ? `تم تسجيل الاستلام، وشُطب ${fmtInt(res.writtenOff)} منتهية سابقاً ✓`
                  : 'تم تسجيل الحركة ✓');
                setReceive(null); load();
              } catch (e: any) { toast(e.message, 'err'); }
            }}>تسجيل</Button>
          </div>
        </Modal>
      )}

      {moveFor && <MovementsModal medicine={moveFor} onClose={() => setMoveFor(null)} />}

      {dispensing && (
        <DispenseModal
          draft={dispensing}
          medicines={rows}
          onChange={setDispensing}
          onClose={() => setDispensing(null)}
          onDone={() => { setDispensing(null); load(); }}
        />
      )}

      {voidId && (
        <Modal title="إلغاء الصرف" onClose={() => setVoidId(null)} width={420}>
          <p className="text-sm text-soft">الأدوية هترجع للمخزون تاني، والحركة هتتسجل كمرتجع.</p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setVoidId(null)}>رجوع</Button>
            <Button variant="danger" onClick={async () => {
              try { await api(`/api/dispenses/${voidId}/void`, { method: 'POST', body: {} }); toast('تم إلغاء الصرف ✓'); setVoidId(null); load(); }
              catch (e: any) { toast(e.message, 'err'); }
            }}>تأكيد الإلغاء</Button>
          </div>
        </Modal>
      )}

      {delId && (
        <Modal title="حذف الدواء" onClose={() => setDelId(null)} width={400}>
          <p className="text-sm text-soft">هل أنت متأكد من الحذف؟</p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDelId(null)}>إلغاء</Button>
            <Button variant="danger" onClick={async () => {
              try { await api(`/api/medicines/${delId}`, { method: 'DELETE' }); toast('تم الحذف'); setDelId(null); load(); }
              catch (e: any) { toast(e.message, 'err'); }
            }}>تأكيد</Button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** The shelf statement for one medicine. */
function MovementsModal({ medicine, onClose }: { medicine: any; onClose: () => void }) {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    api<any>(`/api/medicines/${medicine.id}/movements?pageSize=100`).then(setData).catch(() => {});
  }, [medicine.id]);

  return (
    <Modal title={`حركة المخزون — ${medicine.name}`} onClose={onClose} width={720}>
      {!data ? <div className="py-6 text-center text-sm text-soft">جاري التحميل...</div> : (
        <>
          <div className="mb-3 flex flex-wrap gap-4 text-xs text-soft">
            <span>المخزون الحالي: <b>{fmtInt(data.medicine.stock)}</b></span>
            <span>حد الطلب: {fmtInt(data.medicine.minStock)}</span>
            {data.medicine.expiryDate && <span>الصلاحية: <DateText value={data.medicine.expiryDate} /></span>}
            <span>عدد الحركات: {fmtInt(data.total)}</span>
          </div>
          <Table cols={['التاريخ', 'السبب', 'التغير', 'الرصيد بعد', 'ملاحظة']} rows={data.items}
            empty="لا حركات مسجلة"
            headClasses={['', 'hidden sm:table-cell', '', '', 'hidden sm:table-cell']}
            render={(m: any) => [
              <td key="d" className="td whitespace-nowrap text-xs"><DateText value={m.createdAt} time /></td>,
              <td key="r" className="td hidden text-xs sm:table-cell">{REASON_LABEL[m.reason] ?? m.reason}</td>,
              <td key="c" className={`td font-mono text-xs font-bold ${m.delta < 0 ? 'text-bad-ink' : 'text-ok-ink'}`}>
                {m.delta > 0 ? `+${fmtInt(m.delta)}` : fmtInt(m.delta)}
              </td>,
              <td key="b" className="td font-mono text-xs">{fmtInt(m.balanceAfter)}</td>,
              <td key="n" className="td hidden text-xs text-soft sm:table-cell">{m.note ?? '—'}</td>,
            ]} />
        </>
      )}
    </Modal>
  );
}

/** Hand medicines to a patient, optionally against one of their prescriptions. */
function DispenseModal({ draft, medicines, onChange, onClose, onDone }: {
  draft: any;
  medicines: any[];
  onChange: (next: any) => void;
  onClose: () => void;
  onDone: () => void;
}) {
  const [patients, setPatients] = useState<any[]>([]);
  const [scripts, setScripts] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [unmatched, setUnmatched] = useState(0);
  const { toast } = useToast();

  useEffect(() => { api<any>('/api/patients').then(r => setPatients(Array.isArray(r) ? r : r.items ?? [])).catch(() => {}); }, []);
  useEffect(() => {
    if (!draft.patientId) { setScripts([]); return; }
    // the endpoint answers with a paged envelope; reading it as an array left
    // this picker empty, so a prescription could never be chosen for a dispense
    api<any>(`/api/prescriptions?patientId=${draft.patientId}`).then(r => setScripts(listOf(r))).catch(() => {});
  }, [draft.patientId]);

  const byId = useMemo(() => new Map(medicines.map(m => [m.id, m])), [medicines]);
  const byIdMap = byId;
  // Expired stock is not offerable at the counter at all; the server refuses it
  // too, this just keeps the list honest.
  const dispensable = useMemo(() => medicines.filter(m => m.expiryState !== 'expired'), [medicines]);
  const total = draft.lines.reduce((s: number, l: any) => {
    const m = byId.get(l.medicineId);
    return s + (m ? m.priceMinor * (Number(l.qty) || 0) : 0);
  }, 0);

  const setLine = (index: number, patch: any) =>
    onChange({ ...draft, lines: draft.lines.map((l: any, i: number) => (i === index ? { ...l, ...patch } : l)) });

  const pickPrescription = (id: string) => {
    const rx = scripts.find(s => s.id === id);
    if (!rx) { onChange({ ...draft, prescriptionId: id }); return; }
    // Each line carries the medicine the doctor picked, so the desk confirms
    // quantities instead of guessing which box the prescription meant. A line
    // typed from outside the clinic still falls back to a name match.
    const lines = (rx.medications as { name: string; medicineId?: string | null }[]).map(med => {
      const byId = med.medicineId ? byIdMap.get(med.medicineId) : undefined;
      const hit = byId ?? medicines.find(m => m.name && med.name && (m.name.includes(med.name) || med.name.includes(m.name)));
      return { medicineId: hit?.id ?? '', qty: 1 };
    });
    setUnmatched(lines.filter((l: any) => !l.medicineId).length);
    onChange({ ...draft, prescriptionId: id, lines: lines.length ? lines : draft.lines });
  };

  const submit = async () => {
    setBusy(true);
    try {
      await api('/api/dispenses', {
        method: 'POST',
        body: {
          patientId: draft.patientId,
          prescriptionId: draft.prescriptionId || null,
          doctorId: scripts.find(s => s.id === draft.prescriptionId)?.doctorId ?? null,
          lines: draft.lines.filter((l: any) => l.medicineId).map((l: any) => ({ medicineId: l.medicineId, qty: Number(l.qty) })),
        },
      });
      toast('تم الصرف ✓');
      onDone();
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  return (
    <Modal title="صرف دواء" onClose={onClose} width={720}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="field-label">المريض *</label>
          <select className="inp" value={draft.patientId}
            onChange={e => onChange({ ...draft, patientId: e.target.value, prescriptionId: '' })}>
            <option value="">اختر المريض...</option>
            {patients.map(p => <option key={p.id} value={p.id}>{p.name} — {p.phone}</option>)}
          </select></div>
        <div><label className="field-label">الروشتة (اختياري)</label>
          <select className="inp" value={draft.prescriptionId} disabled={!draft.patientId}
            onChange={e => pickPrescription(e.target.value)}>
            <option value="">بدون روشتة</option>
            {scripts.map(s => <option key={s.id} value={s.id}><DateText value={s.createdAt} /> — {s.diagnosis}</option>)}
          </select></div>
      </div>

      <div className="mt-4">
        <div className="mb-2 text-xs font-bold text-soft">الأصناف</div>
        <div className="grid gap-2">
          {draft.lines.map((line: any, i: number) => {
            const med = byId.get(line.medicineId);
            return (
              <div key={i} className="flex items-center gap-2">
                <select className="inp grow" value={line.medicineId} onChange={e => setLine(i, { medicineId: e.target.value })}>
                  <option value="">اختر الدواء...</option>
                  {dispensable.map(m => (
                    <option key={m.id} value={m.id}>{m.name} — متاح {fmtInt(m.stock)}</option>
                  ))}
                </select>
                <input className="inp w-24" dir="ltr" inputMode="numeric" value={line.qty}
                  onChange={e => setLine(i, { qty: e.target.value })} />
                <span className="w-24 whitespace-nowrap text-xs text-soft">{med ? fmtEGP(med.priceMinor * (Number(line.qty) || 0)) : '—'}</span>
                <Button size="sm" variant="outline" onClick={() => onChange({ ...draft, lines: draft.lines.filter((_: any, j: number) => j !== i) })}><Ico name="close" className="h-4 w-4" /></Button>
              </div>
            );
          })}
        </div>
        <Button size="sm" variant="outline" className="mt-2"
          onClick={() => onChange({ ...draft, lines: [...draft.lines, { medicineId: '', qty: 1 }] })}>+ بند</Button>
        {unmatched > 0 && (
          <div className="mt-2 text-xs text-warn-ink">
            {fmtInt(unmatched)} صنف في الروشتة غير موجود في المخزون — يشتريه المريض من خارج العيادة.
          </div>
        )}
        {dispensable.length < medicines.length && (
          <div className="mt-2 text-xs text-warn-ink">
            {fmtInt(medicines.length - dispensable.length)} دواء منتهي الصلاحية غير ظاهر هنا — يجب شطبه من المخزون.
          </div>
        )}
        {draft.lines.some((l: any) => {
          const m = byId.get(l.medicineId);
          return m && Number(l.qty) > m.stock;
        }) && (
          <div className="mt-2 text-xs font-bold text-bad-ink">فيه كمية أكبر من المتاح في المخزون</div>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between">
        <div className="text-sm font-bold">الإجمالي: <span className="font-mono">{fmtEGP(total)}</span></div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onClose}>إلغاء</Button>
          <Button disabled={busy || !draft.patientId} onClick={submit}>تم الصرف</Button>
        </div>
      </div>
    </Modal>
  );
}
