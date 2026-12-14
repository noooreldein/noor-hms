'use client';
import { doctorName } from '@/lib/format';
import { useCallback, useEffect, useState } from 'react';
import { api, listOf } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Table } from '@/components/ui/Table';
import { useToast } from '@/components/ui/Toast';
import { fmtDate } from '@/lib/dates';
import { expiredMedicineMessage } from '@/lib/pharmacy-messages';
import { DateText } from '@/components/Unit';

interface MedLine { name: string; dose: string; duration: string; medicineId?: string | null }

/** The shelf line a typed name refers to, exact name first then a contains match. */
function shelfMatch(meds: any[], name: string) {
  const clean = name.replace(/\s+/g, ' ').trim();
  if (!clean) return undefined;
  return meds.find(m => m.name === clean)
    ?? meds.find(m => m.name.includes(clean) || clean.includes(m.name));
}

export default function PrescriptionsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [delFor, setDelFor] = useState<any>(null);
  const [patients, setPatients] = useState<any[]>([]);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [meds, setMeds] = useState<any[]>([]);
  const [form, setForm] = useState<any>(null);
  const [view, setView] = useState<any>(null);
  const { toast } = useToast();

  const load = useCallback(() => {
    api('/api/prescriptions').then(r => setRows(listOf(r))).catch(e => toast(e.message, 'err'));
  }, [toast]);
  useEffect(load, [load]);

  useEffect(() => {
    api('/api/patients').then(r => setPatients(listOf(r))).catch(() => {});
    api('/api/doctors').then(r => setDoctors(listOf(r))).catch(() => {});
    api<any>('/api/medicines').then(r => setMeds(Array.isArray(r) ? r : r.items ?? [])).catch(() => {});
  }, []);

  const openForm = () => {
    if (!patients.length || !doctors.length) return toast('أضف مريضاً وطبيباً أولاً', 'err');
    setForm({
      patientId: patients[0].id, doctorId: doctors[0].id, diagnosis: '', notes: '',
      medications: [{ name: meds[0]?.name ?? '', dose: '', duration: '' }],
    });
  };

  const save = async () => {
    try {
      const res = await api<any>('/api/prescriptions', { method: 'POST', body: form });
      const warn = res?.warnings?.[0];
      toast(warn ? `تم حفظ الروشتة ✓ — ${warn}` : 'تم حفظ الروشتة ✓');
      setForm(null); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  // the same refusal the pharmacy counter gives, said in the room where the
  // drug is chosen instead of after the patient is already at the window
  const expiredLine = form?.medications.find((m: MedLine) => {
    const hit = shelfMatch(meds, m.name);
    return hit && hit.expiryState === 'expired';
  });
  const expiredName = expiredLine ? shelfMatch(meds, expiredLine.name)?.name : null;

  const setLine = (i: number, patch: Partial<MedLine>) =>
    setForm((f: any) => ({ ...f, medications: f.medications.map((m: MedLine, mi: number) => mi === i ? { ...m, ...patch } : m) }));

  return (
    <>
      <div className="mb-4 flex items-center gap-3">
        <div>
          <h1 className="text-xl font-extrabold">الروشتات الإلكترونية</h1>
          <div className="text-xs text-slate-500">مرتبطة بملف المريض والطبيب المعالج</div>
        </div>
        <div className="grow" />
        <Button onClick={openForm}>+ روشتة جديدة</Button>
      </div>
      <div className="card card-body p-0">
        <Table cols={['التاريخ', 'المريض', 'الطبيب', 'التشخيص', 'الأدوية', '']} rows={rows}
          headClasses={['hidden sm:table-cell', '', 'hidden sm:table-cell', 'hidden sm:table-cell', '', '']}
          render={p => [
            <td key="d" className="td hidden font-mono text-xs sm:table-cell"><DateText value={p.createdAt} /></td>,
            <td key="p" className="td font-semibold">{p.patient}</td>,
            <td key="dr" className="td hidden text-slate-500 sm:table-cell">{p.doctor}</td>,
            <td key="dg" className="td hidden sm:table-cell">{p.diagnosis}</td>,
            <td key="m" className="td">{(p.medications as MedLine[]).length} دواء</td>,
            <td key="a" className="td whitespace-nowrap">
              <Button size="sm" variant="outline" onClick={() => setView(p)}>عرض</Button>
              {' '}<Button size="sm" variant="danger" onClick={() => setDelFor(p)}>حذف</Button>
            </td>,
          ]} />
      </div>

      {delFor && (
        <Modal title="حذف الروشتة" onClose={() => setDelFor(null)} width={400}>
          <p className="text-sm leading-6">
            هتحذف روشتة <b>{delFor.patient}</b> — <DateText value={delFor.createdAt} />، {(delFor.medications as MedLine[]).length} دواء
            {delFor.diagnosis ? `، التشخيص: ${delFor.diagnosis}` : ''}.
          </p>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            الروشتة بتتشال من سجل المريض خالص ومش بترجع. لو عايز تسجل روشتة بدالها، سيبها واكتب الجديدة.
          </p>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button onClick={() => setDelFor(null)}>سيب الروشتة زي ما هي</Button>
            <Button variant="outline" onClick={async () => {
              try { await api(`/api/prescriptions/${delFor.id}`, { method: 'DELETE' }); toast('تم الحذف'); setDelFor(null); load(); }
              catch (e: any) { toast(e.message, 'err'); }
            }}>أيوه، احذف الروشتة</Button>
          </div>
        </Modal>
      )}

      {view && (
        <Modal title={`روشتة — ${view.patient}`} onClose={() => setView(null)}>
          <div className="text-xs text-slate-500"><DateText value={view.createdAt} /> · {doctorName(view.doctor)}</div>
          <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm"><b>التشخيص:</b> {view.diagnosis}</div>
          <table className="mt-3 w-full">
            <thead><tr><th className="th">الدواء</th><th className="th">الجرعة</th><th className="th">المدة</th></tr></thead>
            <tbody>
              {(view.medications as MedLine[]).map((m, i) => (
                <tr key={i}><td className="td">{m.name}</td><td className="td">{m.dose || '—'}</td><td className="td">{m.duration || '—'}</td></tr>
              ))}
            </tbody>
          </table>
          {view.notes && <div className="mt-2 text-xs text-slate-500">{view.notes}</div>}
        </Modal>
      )}

      {form && (
        <Modal title="روشتة جديدة" onClose={() => setForm(null)} width={620}>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="field-label">المريض</label>
              <select className="inp" value={form.patientId} onChange={e => setForm({ ...form, patientId: e.target.value })}>
                {patients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select></div>
            <div><label className="field-label">الطبيب</label>
              <select className="inp" value={form.doctorId} onChange={e => setForm({ ...form, doctorId: e.target.value })}>
                {doctors.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select></div>
            <div className="col-span-2"><label className="field-label">التشخيص *</label>
              <input className="inp" value={form.diagnosis} onChange={e => setForm({ ...form, diagnosis: e.target.value })} /></div>
          </div>
          <label className="field-label mt-2">الأدوية</label>
          {form.medications.map((m: MedLine, i: number) => {
            const hit = shelfMatch(meds, m.name);
            const hint = !m.name.trim()
              ? null
              : !hit
                ? <span className="text-slate-500">مش في مخزون العيادة — المريض هيجيبه من برة</span>
                : hit.expiryState === 'expired'
                  ? <span className="font-bold text-red-600">{expiredMedicineMessage(hit.name)}</span>
                  : hit.stock <= 0
                    ? <span className="text-amber-700">المخزون خلص</span>
                    : <span className={hit.expiryState === 'expiring' ? 'text-amber-700' : 'text-emerald-700'}>
                        متاح {hit.stock}
                        {hit.expiryDate ? <> · ينتهي <DateText value={hit.expiryDate} /></> : ''}
                      </span>;
            return (
              <div key={i} className="mb-2">
                <div className="grid grid-cols-6 gap-2">
                  <input className="inp col-span-3" list="meds" placeholder="الدواء" value={m.name}
                    onChange={e => setLine(i, { name: e.target.value, medicineId: shelfMatch(meds, e.target.value)?.id ?? null })} />
                  <input className="inp col-span-2" placeholder="الجرعة (1×2...)" value={m.dose} onChange={e => setLine(i, { dose: e.target.value })} />
                  <input className="inp" placeholder="المدة" value={m.duration} onChange={e => setLine(i, { duration: e.target.value })} />
                </div>
                {hint && <div className="mt-1 text-xs">{hint}</div>}
              </div>
            );
          })}
          <datalist id="meds">{meds.map(m => <option key={m.id} value={m.name} />)}</datalist>
          <Button size="sm" variant="outline" onClick={() => setForm({ ...form, medications: [...form.medications, { name: '', dose: '', duration: '' }] })}>+ دواء</Button>
          <div className="mt-2"><label className="field-label">ملاحظات</label>
            <input className="inp" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>
          <div className="mt-4 flex items-center justify-end gap-2">
            {expiredName && <span className="text-xs text-red-600">شيل الدواء المنتهي الأول.</span>}
            <Button variant="outline" onClick={() => setForm(null)}>إلغاء</Button>
            <Button onClick={save} disabled={!!expiredName}>حفظ الروشتة</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
