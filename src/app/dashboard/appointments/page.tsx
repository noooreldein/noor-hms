'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Table } from '@/components/ui/Table';
import { Badge, statusBadge } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { fmtDateTime } from '@/lib/dates';

const STATUSES = [
  { key: '', label: 'الكل' },
  { key: 'SCHEDULED', label: 'محجوز' },
  { key: 'COMPLETED', label: 'تم' },
  { key: 'CANCELLED', label: 'ملغي' },
  { key: 'NO_SHOW', label: 'لم يحضر' },
];

export default function AppointmentsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [status, setStatus] = useState('');
  const [patients, setPatients] = useState<any[]>([]);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [form, setForm] = useState<any>(null);
  const { toast } = useToast();

  const load = useCallback(() => {
    api(`/api/appointments${status ? `?status=${status}` : ''}`).then(setRows).catch(e => toast(e.message, 'err'));
  }, [status, toast]);
  useEffect(load, [load]);

  useEffect(() => {
    api('/api/patients').then(setPatients).catch(() => {});
    api('/api/doctors').then(setDoctors).catch(() => {});
  }, []);

  const openForm = () => {
    if (!patients.length) return toast('أضف مريضاً أولاً', 'err');
    if (!doctors.length) return toast('أضف طبيباً أولاً', 'err');
    const d = new Date(); d.setMinutes(0);
    setForm({ patientId: patients[0].id, doctorId: doctors[0].id, date: d.toISOString().slice(0, 16), reason: '' });
  };

  const save = async () => {
    try {
      await api('/api/appointments', { method: 'POST', body: { ...form, date: new Date(form.date).toISOString() } });
      toast('تم حجز الموعد ✓'); setForm(null); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const setSt = async (id: string, s: string) => {
    try { await api(`/api/appointments/${id}`, { method: 'PATCH', body: { status: s } }); load(); }
    catch (e: any) { toast(e.message, 'err'); }
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div>
          <h1 className="text-xl font-extrabold">المواعيد</h1>
          <div className="text-xs text-slate-500">{rows.length} موعد</div>
        </div>
        <div className="grow" />
        {STATUSES.map(s => (
          <button key={s.key} onClick={() => setStatus(s.key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${status === s.key ? 'bg-brand-600 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>
            {s.label}
          </button>
        ))}
        <Button onClick={openForm}>+ موعد جديد</Button>
      </div>
      <div className="card card-body p-0">
        <Table cols={['التاريخ', 'المريض', 'الطبيب', 'السبب', 'الحالة', '']} rows={rows}
          render={a => {
            const s = statusBadge(a.status);
            return [
              <td key="d" className="td font-mono text-xs">{fmtDateTime(a.date)}</td>,
              <td key="p" className="td font-semibold">{a.patient}</td>,
              <td key="dr" className="td text-slate-500">{a.doctor}</td>,
              <td key="r" className="td text-xs text-slate-500">{a.reason || '—'}</td>,
              <td key="s" className="td"><Badge tone={s.tone}>{s.label}</Badge></td>,
              <td key="a" className="td whitespace-nowrap">
                {a.status === 'SCHEDULED' && <>
                  <Button size="sm" variant="outline" onClick={() => setSt(a.id, 'COMPLETED')}>تم ✓</Button>
                  {' '}<Button size="sm" variant="danger" onClick={() => setSt(a.id, 'CANCELLED')}>إلغاء</Button>
                  {' '}<Button size="sm" variant="outline" onClick={() => setSt(a.id, 'NO_SHOW')}>لم يحضر</Button>
                </>}
              </td>,
            ];
          }} />
      </div>
      {form && (
        <Modal title="حجز موعد" onClose={() => setForm(null)}>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="field-label">المريض</label>
              <select className="inp" value={form.patientId} onChange={e => setForm({ ...form, patientId: e.target.value })}>
                {patients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select></div>
            <div><label className="field-label">الطبيب</label>
              <select className="inp" value={form.doctorId} onChange={e => setForm({ ...form, doctorId: e.target.value })}>
                {doctors.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select></div>
            <div className="col-span-2"><label className="field-label">التاريخ والوقت</label>
              <input className="inp" type="datetime-local" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></div>
            <div className="col-span-2"><label className="field-label">سبب الزيارة</label>
              <input className="inp" value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} /></div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setForm(null)}>إلغاء</Button>
            <Button onClick={save}>حجز</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
