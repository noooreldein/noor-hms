'use client';
import { useEffect, useState } from 'react';
import { api, listOf } from '@/lib/client';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { fmtDate } from '@/lib/dates';
import { doctorName } from '@/lib/format';
import { DateText } from '@/components/Unit';

export default function MyPrescriptionsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [view, setView] = useState<any>(null);
  useEffect(() => {
    api('/api/patient/prescriptions').then(r => setRows(listOf(r))).catch(e => console.log(e));
  }, []);

  return (
    <>
      <h1 className="mb-2 text-xl font-extrabold">روشتاتي</h1>
      <p className="mb-6 text-xs text-soft">كل الروشتات اللي صرفها لك أطباؤك — في مكان واحد</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(p => (
          <div key={p.id} className="card p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-soft"><DateText value={p.createdAt} /></span>
              <span className="badge bg-primary-soft text-primary-text">{(p.medications as any[]).length} دواء</span>
            </div>
            <div className="mt-2 font-bold">{p.diagnosis}</div>
            <div className="mt-1 text-xs text-soft">{doctorName(p.doctor)} · {p.clinic}</div>
            <button className="btn-outline btn-sm mt-3" onClick={() => setView(p)}>عرض الروشتة</button>
          </div>
        ))}
        {!rows.length && <div className="card p-10 text-center text-sm text-soft sm:col-span-2 lg:col-span-3">لا روشتات بعد</div>}
      </div>
      {view && (
        <Modal title={view.diagnosis} onClose={() => setView(null)}>
          <div className="text-xs text-soft"><DateText value={view.createdAt} /> · {doctorName(view.doctor)} · {view.clinic}</div>
          <table className="mt-3 w-full">
            <thead><tr><th className="th">الدواء</th><th className="th">الجرعة</th><th className="th">المدة</th></tr></thead>
            <tbody>
              {(view.medications as any[]).map((m, i) => (
                <tr key={i}><td className="td">{m.name}</td><td className="td">{m.dose || '—'}</td><td className="td">{m.duration || '—'}</td></tr>
              ))}
            </tbody>
          </table>
          {view.notes && <div className="mt-2 rounded-lg bg-canvas p-3 text-xs text-soft">{view.notes}</div>}
        </Modal>
      )}
    </>
  );
}
