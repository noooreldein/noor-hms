'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, listOf } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Table } from '@/components/ui/Table';
import { Badge } from '@/components/ui/Badge';
import { RowMenu } from '@/components/ui/RowMenu';
import { SearchBox } from '@/components/ui/SearchBox';
import { useToast } from '@/components/ui/Toast';
import { fmtDate } from '@/lib/dates';
import { DateField } from '@/components/ui/DateField';
import { Ident } from '@/components/ui/Ident';
import { GENDER_OPTIONS, genderLabel } from '@/lib/gender';

const empty = { name: '', phone: '', email: '', gender: '', birthDate: '', address: '', notes: '', nationalId: '' };

export default function PatientsPage() {
  const router = useRouter();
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
          <div className="text-xs text-soft">سجل مرضى عيادتك — معزول تماماً عن باقي الحسابات</div>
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
          onRowClick={p => { if (!p.deletedAt) router.push(`/dashboard/patients/${p.id}`); }}
          render={p => {
            const genderWord = genderLabel(p.gender);
            return [
            // the name is the anchor, so the file can be middle-clicked into a new tab
            // like any list of records; the row around it is the same link for the people
            // who click the line instead of the word
            <td key="n" className="td font-semibold">
              {p.deletedAt
                ? <span>{p.name}</span>
                : <Link href={`/dashboard/patients/${p.id}`} className="text-primary-700 hover:underline">{p.name}</Link>}
              {p.deletedAt && <Badge tone="red">محذوف</Badge>}
            </td>,
            <td key="p" className="td font-mono text-xs"><Ident>{p.phone}</Ident></td>,
            <td key="g" className="td hidden sm:table-cell">
              {genderWord === '—' ? <span className="text-soft">—</span> : <Badge tone="gray">{genderWord}</Badge>}
            </td>,
            <td key="b" className="td hidden text-xs text-soft sm:table-cell">{p.birthDate ? fmtDate(p.birthDate) : '—'}</td>,
            // two lines, then an ellipsis only where the text actually overflows: a single
            // line clipped all nine notes at the same point, so the column read as nine
            // cut-off sentences rather than as nine notes
            <td key="no" className="td hidden max-w-64 text-xs leading-5 text-soft sm:table-cell" title={p.notes || undefined}>
              <span className="line-clamp-2">{p.notes || '—'}</span>
            </td>,
            <td key="a" className="td whitespace-nowrap text-end">
              {p.deletedAt ? (
                <Button size="sm" variant="outline" onClick={() => restore(p.id)}>استرجاع</Button>
              ) : (
                <RowMenu
                  heading={p.name}
                  actions={[
                    { label: 'فتح الملف', onClick: () => router.push(`/dashboard/patients/${p.id}`) },
                    { label: 'تعديل', onClick: () => setForm({ ...empty, ...p, birthDate: p.birthDate?.slice(0, 10) }) },
                    // a filled red button on every row read as nine alarms; the menu
                    // carries it, and it names the patient it will remove
                    { label: `حذف ${p.name}`, dangerous: true, onClick: () => setDelId(p.id) },
                  ]}
                />
              )}
            </td>,
          ]; }}
        />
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
              <p className="mt-1 text-[11px] text-soft">لو كتبته بنملأ تاريخ الميلاد والنوع منه، وبنراجع الرقم قبل الحفظ.</p></div>
            <div><label className="field-label">النوع</label>
              <select className="inp" value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })}>
                <option value="">—</option>
                {GENDER_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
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
            <p className="mt-3 rounded-lg bg-warn-fill px-3 py-2 text-xs font-semibold text-warn-ink">{warn}</p>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setForm(null); setWarn(''); }}>إغلاق</Button>
            <Button onClick={save}>حفظ</Button>
          </div>
        </Modal>
      )}
      {delId && (
        <Modal title="حذف المريض" onClose={() => setDelId(null)} width={400}>
          <p className="text-sm text-soft">
            سيُنقل المريض وكل مواعيده وروشتاته وفواتيره ومرفقاته إلى قائمة المحذوفة، ولن تظهر في السجلات.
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
