'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { fmtEGP } from '@/lib/money';

const empty = { name: '', specialty: '', phone: '', fee: 0 };

export default function DoctorsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState<any>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const { toast } = useToast();

  const load = useCallback(() => {
    api('/api/doctors').then(setRows).catch(e => toast(e.message, 'err'));
  }, [toast]);
  useEffect(load, [load]);

  const save = async () => {
    try {
      if (form.id) await api(`/api/doctors/${form.id}`, { method: 'PATCH', body: form });
      else await api('/api/doctors', { method: 'POST', body: form });
      toast('تم حفظ الطبيب ✓'); setForm(null); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  return (
    <>
      <div className="mb-4 flex items-center gap-3">
        <div>
          <h1 className="text-xl font-extrabold">الأطباء</h1>
          <div className="text-xs text-slate-500">حد الباقة يظهر تلقائياً — طوّر خطتك لإضافة المزيد</div>
        </div>
        <div className="grow" />
        <Button onClick={() => setForm(empty)}>+ طبيب جديد</Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(d => (
          <div key={d.id} className="card p-5">
            <div className="flex items-start justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-lg font-extrabold text-brand-700">
                {d.name.replace('د. ', '').charAt(0)}
              </div>
              <Badge tone="primary">{d.specialty}</Badge>
            </div>
            <div className="mt-3 font-bold">{d.name}</div>
            <div className="mt-1 text-xs text-slate-500">كشف: {fmtEGP(d.fee)} {d.phone ? `· ${d.phone}` : ''}</div>
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setForm({ ...d })}>تعديل</Button>
              <Button size="sm" variant="danger" onClick={() => setDelId(d.id)}>حذف</Button>
            </div>
          </div>
        ))}
        {!rows.length && <div className="card p-10 text-center text-sm text-slate-500 sm:col-span-2 lg:col-span-3">لا أطباء بعد — أضف طبيبك الأول</div>}
      </div>
      {form && (
        <Modal title={form.id ? 'تعديل طبيب' : 'طبيب جديد'} onClose={() => setForm(null)}>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2"><label className="field-label">الاسم *</label>
              <input className="inp" placeholder="د. ..." value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
            <div><label className="field-label">التخصص *</label>
              <input className="inp" value={form.specialty} onChange={e => setForm({ ...form, specialty: e.target.value })} /></div>
            <div><label className="field-label">الهاتف</label>
              <input className="inp" dir="ltr" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
            <div><label className="field-label">سعر الكشف</label>
              <input className="inp" type="number" value={form.fee} onChange={e => setForm({ ...form, fee: Number(e.target.value) })} /></div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setForm(null)}>إلغاء</Button>
            <Button onClick={save}>حفظ</Button>
          </div>
        </Modal>
      )}
      {delId && (
        <Modal title="حذف الطبيب" onClose={() => setDelId(null)} width={400}>
          <p className="text-sm text-slate-600">سيتم حذف الطبيب ومواعيده. هل أنت متأكد؟</p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDelId(null)}>إلغاء</Button>
            <Button variant="danger" onClick={async () => {
              try { await api(`/api/doctors/${delId}`, { method: 'DELETE' }); toast('تم الحذف'); setDelId(null); load(); }
              catch (e: any) { toast(e.message, 'err'); }
            }}>تأكيد</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
