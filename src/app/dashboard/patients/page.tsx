'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, listOf } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Table } from '@/components/ui/Table';
import { Badge } from '@/components/ui/Badge';
import { SearchBox } from '@/components/ui/SearchBox';
import { useToast } from '@/components/ui/Toast';
import { fmtDate } from '@/lib/dates';
import { DateField } from '@/components/ui/DateField';
import { Ident } from '@/components/ui/Ident';

const empty = { name: '', phone: '', email: '', gender: '', birthDate: '', address: '', notes: '', nationalId: '' };

export default function PatientsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [form, setForm] = useState<any>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);
  const [warn, setWarn] = useState('');
  const { toast } = useToast();

  const load = useCallback(() => {
    const params = new URLSearchParams({ q });
    if (showDeleted) params.set('deleted', '1');
    api(`/api/patients?${params.toString()}`).then(r => setRows(listOf(r))).catch(e => toast(e.message, 'err'));
  }, [q, showDeleted, toast]);
  useEffect(load, [load]);

  const save = async () => {
    try {
      const res = form.id
        ? await api(`/api/patients/${form.id}`, { method: 'PATCH', body: form })
        : await api('/api/patients', { method: 'POST', body: form });
      if (res?.warnings?.length) {
        // saved, but the number needs a second look: keep the form open and say why
        setWarn(res.warnings[0]);
        toast('تم الحفظ مع تنبيه', 'err');
        load();
        return;
      }
      toast('تم حفظ بيانات المريض ✓');
      setForm(null); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const restore = async (id: string) => {
    try {
      await api(`/api/patients/${id}/restore`, { method: 'POST' });
      toast('تم استرجاع المريض وملفه ✓'); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-extrabold">المرضى</h1>
          <div className="text-xs text-slate-500">سجل مرضى عيادتك — معزول تماماً عن باقي الحسابات</div>
        </div>
        <div className="grow" />
        <SearchBox value={q} onChange={setQ} placeholder="بحث بالاسم أو الهاتف أو الرقم القومي..." />
        <Button variant="outline" onClick={() => setShowDeleted(v => !v)}>
          {showDeleted ? 'المرضى الحاليين' : 'المحذوفة'}
        </Button>
        {!showDeleted && <Button onClick={() => { setWarn(''); setForm(empty); }}>+ مريض جديد</Button>}
      </div>
      <div className="card card-body p-0">
        <Table cols={['الاسم', 'الهاتف', 'النوع', 'تاريخ الميلاد', 'ملاحظات', '']} rows={rows}
          headClasses={['', '', 'hidden sm:table-cell', 'hidden sm:table-cell', 'hidden sm:table-cell', '']}
          render={p => [
            <td key="n" className="td font-semibold">
              {p.name}
              {p.deletedAt && <Badge tone="red">محذوف</Badge>}
            </td>,
            <td key="p" className="td font-mono text-xs"><Ident>{p.phone}</Ident></td>,
            <td key="g" className="td hidden sm:table-cell">{p.gender ? <Badge tone="primary">{p.gender}</Badge> : '—'}</td>,
            <td key="b" className="td hidden text-xs text-slate-500 sm:table-cell">{p.birthDate ? fmtDate(p.birthDate) : '—'}</td>,
            <td key="no" className="td hidden max-w-48 truncate text-xs text-slate-500 sm:table-cell">{p.notes || '—'}</td>,
            <td key="a" className="td whitespace-nowrap">
              {p.deletedAt ? (
                <Button size="sm" variant="outline" onClick={() => restore(p.id)}>استرجاع</Button>
              ) : (
                <>
                  <Button size="sm" variant="outline" onClick={() => setForm({ ...empty, ...p, birthDate: p.birthDate?.slice(0, 10) })}>تعديل</Button>
                  {' '}<Button size="sm" variant="danger" onClick={() => setDelId(p.id)}>حذف</Button>
                </>
              )}
            </td>,
          ]} />
      </div>
      {form && (
        <Modal title={form.id ? 'تعديل مريض' : 'مريض جديد'} onClose={() => setForm(null)}>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2"><label className="field-label">الاسم *</label>
              <input className="inp" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
            <div><label className="field-label">الهاتف</label>
              <input className="inp" dir="ltr" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
            <div className="col-span-2"><label className="field-label">الرقم القومي (اختياري)</label>
              <input className="inp" dir="ltr" inputMode="numeric" maxLength={14} placeholder="14 رقماً"
                value={form.nationalId ?? ''} onChange={e => setForm({ ...form, nationalId: e.target.value })} />
              <p className="mt-1 text-[11px] text-slate-500">لو كتبته بنملأ تاريخ الميلاد والنوع منه، وبنراجع الرقم قبل الحفظ.</p></div>
            <div><label className="field-label">النوع</label>
              <select className="inp" value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })}>
                <option value="">—</option><option value="ذكر">ذكر</option><option value="أنثى">أنثى</option>
              </select></div>
            <div><label className="field-label">تاريخ الميلاد</label>
              <DateField value={form.birthDate} onChange={iso => setForm({ ...form, birthDate: iso })} /></div>
            <div><label className="field-label">البريد</label>
              <input className="inp" dir="ltr" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
            <div className="col-span-2"><label className="field-label">العنوان</label>
              <input className="inp" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} /></div>
            <div className="col-span-2"><label className="field-label">ملاحظات طبية (حساسية، أمراض مزمنة...)</label>
              <textarea className="inp" rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
          {warn && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">{warn}</p>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setForm(null); setWarn(''); }}>إغلاق</Button>
            <Button onClick={save}>حفظ</Button>
          </div>
        </Modal>
      )}
      {delId && (
        <Modal title="حذف المريض" onClose={() => setDelId(null)} width={400}>
          <p className="text-sm text-slate-600">
            هيتنقل المريض وكل مواعيده وروشتاته وفواتيره ومرفقاته لقائمة المحذوفة، ومش هتظهر في السجلات.
            تقدر ترجعه في أي وقت من زرار «المحذوفة».
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDelId(null)}>إلغاء</Button>
            <Button variant="danger" onClick={async () => {
              try { await api(`/api/patients/${delId}`, { method: 'DELETE' }); toast('تم نقل المريض للمحذوفة'); setDelId(null); load(); }
              catch (e: any) { toast(e.message, 'err'); }
            }}>تأكيد الحذف</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
