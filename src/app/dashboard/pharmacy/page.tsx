'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Table } from '@/components/ui/Table';
import { Badge } from '@/components/ui/Badge';
import { SearchBox } from '@/components/ui/SearchBox';
import { StatCard } from '@/components/ui/StatCard';
import { useToast } from '@/components/ui/Toast';
import { fmtEGP } from '@/lib/money';

const empty = { name: '', category: '', price: '', stock: 0, minStock: 5 };

export default function PharmacyPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [form, setForm] = useState<any>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const { toast } = useToast();

  const load = useCallback(() => {
    api(`/api/medicines?q=${encodeURIComponent(q)}`).then(setRows).catch(e => toast(e.message, 'err'));
  }, [q, toast]);
  useEffect(load, [load]);

  const save = async () => {
    try {
      if (form.id) await api(`/api/medicines/${form.id}`, { method: 'PATCH', body: form });
      else await api('/api/medicines', { method: 'POST', body: form });
      toast('تم الحفظ ✓'); setForm(null); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const low = rows.filter(m => m.stock <= m.minStock);
  const value = rows.reduce((s, m) => s + m.stock * m.priceMinor, 0);

  const stockBadge = (m: any) =>
    m.stock === 0 ? <Badge tone="red">نفد</Badge>
      : m.stock <= m.minStock ? <Badge tone="amber">{m.stock} — أعد الطلب</Badge>
      : <Badge tone="green">{m.stock}</Badge>;

  return (
    <>
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <StatCard label="أدوية مسجلة" value={rows.length} />
        <StatCard label="قيمة المخزون" value={fmtEGP(value)} tone="text-brand-600" />
        <StatCard label="يحتاج تعويض" value={low.length} tone={low.length ? 'text-amber-600' : 'text-slate-900'} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-extrabold">الصيدلية</h1>
        <div className="grow" />
        <SearchBox value={q} onChange={setQ} placeholder="بحث بالاسم أو التصنيف..." />
        <Button onClick={() => setForm(empty)}>+ دواء جديد</Button>
      </div>
      <div className="card card-body p-0">
        <Table cols={['الدواء', 'التصنيف', 'السعر', 'المخزون', 'حد الطلب', '']} rows={rows}
          render={m => [
            <td key="n" className="td font-semibold">{m.name}</td>,
            <td key="c" className="td"><Badge tone="primary">{m.category}</Badge></td>,
            <td key="p" className="td font-mono text-xs">{fmtEGP(m.priceMinor)}</td>,
            <td key="s" className="td">{stockBadge(m)}</td>,
            <td key="m" className="td text-slate-500">{m.minStock}</td>,
            <td key="a" className="td whitespace-nowrap">
              <Button size="sm" variant="outline" onClick={() => setForm({ ...m, price: (m.priceMinor / 100).toFixed(2) })}>تعديل</Button>
              {' '}<Button size="sm" variant="danger" onClick={() => setDelId(m.id)}>حذف</Button>
            </td>,
          ]} />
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
            <div><label className="field-label">المخزون</label>
              <input className="inp" type="number" value={form.stock} onChange={e => setForm({ ...form, stock: Number(e.target.value) })} /></div>
            <div><label className="field-label">حد إعادة الطلب</label>
              <input className="inp" type="number" value={form.minStock} onChange={e => setForm({ ...form, minStock: Number(e.target.value) })} /></div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setForm(null)}>إلغاء</Button>
            <Button onClick={save}>حفظ</Button>
          </div>
        </Modal>
      )}
      {delId && (
        <Modal title="حذف الدواء" onClose={() => setDelId(null)} width={400}>
          <p className="text-sm text-slate-600">هل أنت متأكد من الحذف؟</p>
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
