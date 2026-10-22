'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Table } from '@/components/ui/Table';
import { Badge, statusBadge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { StatCard } from '@/components/ui/StatCard';
import { useToast } from '@/components/ui/Toast';
import { fmtEGP, total } from '@/lib/money';
import { fmtDate } from '@/lib/dates';

export default function BillingPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [patients, setPatients] = useState<any[]>([]);
  const [form, setForm] = useState<any>(null);
  const [view, setView] = useState<any>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const { toast } = useToast();

  const load = useCallback(() => {
    api('/api/invoices').then(setRows).catch(e => toast(e.message, 'err'));
  }, [toast]);
  useEffect(load, [load]);
  useEffect(() => { api('/api/patients').then(setPatients).catch(() => {}); }, []);

  const paidTotal = rows.filter(i => i.status === 'PAID').reduce((s, i) => s + i.total, 0);
  const dueTotal = rows.filter(i => i.status === 'UNPAID').reduce((s, i) => s + i.total, 0);

  const openForm = () => {
    if (!patients.length) return toast('أضف مريضاً أولاً', 'err');
    setForm({ patientId: patients[0].id, status: 'PAID', items: [{ desc: 'كشف طبي', qty: 1, price: 0 }] });
  };

  const save = async () => {
    try {
      const sum = total(form.items);
      if (!sum) return toast('أضف أسعاراً صحيحة', 'err');
      await api('/api/invoices', { method: 'POST', body: form });
      toast('تم إصدار الفاتورة ✓'); setForm(null); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const print = (inv: any) => {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="UTF-8"><title>${inv.number}</title>
      <style>body{font-family:Tahoma,sans-serif;padding:36px;max-width:680px;margin:0 auto}
      h1{color:#4f46e5}table{width:100%;border-collapse:collapse;margin-top:16px}
      th,td{padding:8px 12px;text-align:right;border-bottom:1px solid #ddd;font-size:13px}th{background:#f1f5f9}
      .tot{display:flex;justify-content:space-between;margin-top:16px;font-size:17px;font-weight:700}</style></head><body>
      <h1>فاتورة ${inv.number}</h1><p style="color:#777;font-size:13px">المريض: <b>${inv.patient}</b> — ${fmtDate(inv.issuedAt)}</p>
      <table><thead><tr><th>البند</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>
      ${inv.items.map((i: any) => `<tr><td>${i.desc}</td><td>${i.qty}</td><td>${i.price}</td><td>${(i.qty * i.price).toLocaleString()}</td></tr>`).join('')}
      </tbody></table><div class="tot"><span>الإجمالي</span><span>${inv.total.toLocaleString()} ج.م</span></div>
      <script>print()<\/script></body></html>`);
    w.document.close();
  };

  const setLine = (i: number, patch: any) =>
    setForm((f: any) => ({ ...f, items: f.items.map((x: any, xi: number) => xi === i ? { ...x, ...patch } : x) }));

  return (
    <>
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <StatCard label="محصل" value={fmtEGP(paidTotal)} tone="text-emerald-600" />
        <StatCard label="مستحق" value={fmtEGP(dueTotal)} tone={dueTotal ? 'text-red-600' : 'text-slate-900'} />
        <StatCard label="عدد الفواتير" value={rows.length} />
      </div>
      <div className="mb-4 flex items-center gap-3">
        <h1 className="text-xl font-extrabold">الفواتير</h1>
        <div className="grow" />
        <Button onClick={openForm}>+ فاتورة جديدة</Button>
      </div>
      <div className="card card-body p-0">
        <Table cols={['الرقم', 'المريض', 'التاريخ', 'الإجمالي', 'الحالة', '']} rows={rows}
          render={inv => {
            const s = statusBadge(inv.status);
            return [
              <td key="n" className="td font-mono text-xs">{inv.number}</td>,
              <td key="p" className="td font-semibold">{inv.patient}</td>,
              <td key="d" className="td text-xs text-slate-500">{fmtDate(inv.issuedAt)}</td>,
              <td key="t" className="td font-mono font-bold">{fmtEGP(inv.total)}</td>,
              <td key="s" className="td">
                <button onClick={async () => {
                  try { await api(`/api/invoices/${inv.id}`, { method: 'PATCH', body: { status: inv.status === 'PAID' ? 'UNPAID' : 'PAID' } }); load(); }
                  catch (e: any) { toast(e.message, 'err'); }
                }}><Badge tone={s.tone}>{s.label}</Badge></button>
              </td>,
              <td key="a" className="td whitespace-nowrap">
                <Button size="sm" variant="outline" onClick={() => print(inv)}>طباعة</Button>
                {' '}<Button size="sm" variant="danger" onClick={() => setDelId(inv.id)}>حذف</Button>
              </td>,
            ];
          }} />
      </div>

      {form && (
        <Modal title="فاتورة جديدة" onClose={() => setForm(null)} width={620}>
          <label className="field-label">المريض</label>
          <select className="inp" value={form.patientId} onChange={e => setForm({ ...form, patientId: e.target.value })}>
            {patients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <label className="field-label mt-2">البنود</label>
          {form.items.map((it: any, i: number) => (
            <div key={i} className="mb-2 grid grid-cols-6 gap-2">
              <input className="inp col-span-3" placeholder="البند" value={it.desc} onChange={e => setLine(i, { desc: e.target.value })} />
              <input className="inp" type="number" min="1" placeholder="كمية" value={it.qty} onChange={e => setLine(i, { qty: Number(e.target.value) })} />
              <input className="inp col-span-1" type="number" placeholder="سعر" value={it.price} onChange={e => setLine(i, { price: Number(e.target.value) })} />
              <button className="btn-danger btn-sm" onClick={() => setForm({ ...form, items: form.items.filter((_: any, xi: number) => xi !== i) })}>✕</button>
            </div>
          ))}
          <Button size="sm" variant="outline" onClick={() => setForm({ ...form, items: [...form.items, { desc: '', qty: 1, price: 0 }] })}>+ بند</Button>
          <div className="mt-3 flex items-center justify-between rounded-lg bg-brand-50 px-4 py-3 font-bold">
            <span>الإجمالي</span><span className="font-mono">{fmtEGP(total(form.items))}</span>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <select className="inp max-w-36" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>
              <option value="PAID">مدفوعة</option><option value="UNPAID">غير مدفوعة</option>
            </select>
            <Button variant="outline" onClick={() => setForm(null)}>إلغاء</Button>
            <Button onClick={save}>إصدار</Button>
          </div>
        </Modal>
      )}
      {delId && (
        <Modal title="حذف الفاتورة" onClose={() => setDelId(null)} width={400}>
          <p className="text-sm text-slate-600">هل أنت متأكد؟</p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDelId(null)}>إلغاء</Button>
            <Button variant="danger" onClick={async () => {
              try { await api(`/api/invoices/${delId}`, { method: 'DELETE' }); toast('تم الحذف'); setDelId(null); load(); }
              catch (e: any) { toast(e.message, 'err'); }
            }}>تأكيد</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
