'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Table } from '@/components/ui/Table';
import { Button } from '@/components/ui/Button';
import { Badge, statusBadge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { fmtDateTime } from '@/lib/dates';

export default function MyAppointmentsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [rateDoc, setRateDoc] = useState<any>(null);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const { toast } = useToast();

  const load = useCallback(() => {
    api('/api/patient/appointments').then(setRows).catch(e => toast(e.message, 'err'));
  }, [toast]);
  useEffect(load, [load]);

  const cancel = async () => {
    try { await api(`/api/patient/appointments/${cancelId}`, { method: 'PATCH' }); toast('تم إلغاء الموعد'); setCancelId(null); load(); }
    catch (e: any) { toast(e.message, 'err'); setCancelId(null); }
  };

  const submitReview = async () => {
    if (!rateDoc?.doctorId) { toast('تعذر تحديد الطبيب — أعد تحميل الصفحة', 'err'); return; }
    try {
      await api('/api/patient/reviews', { method: 'POST', body: { doctorId: rateDoc.doctorId, stars, comment } });
      toast('شكراً لتقييمك ⭐'); setRateDoc(null);
    } catch (e: any) { toast(e.message, 'err'); setRateDoc(null); }
  };

  return (
    <>
      <h1 className="mb-6 text-xl font-extrabold">مواعيدي</h1>
      <div className="card card-body p-0">
        <Table cols={['الموعد', 'الطبيب', 'العيادة', 'الحالة', '']} rows={rows}
          render={a => {
            const s = statusBadge(a.status);
            return [
              <td key="d" className="td font-mono text-xs">{fmtDateTime(a.date)}</td>,
              <td key="dr" className="td font-semibold">د. {a.doctor}
                <div className="text-[11px] font-normal text-slate-500">{a.specialty}</div></td>,
              <td key="c" className="td text-slate-500">{a.clinic}</td>,
              <td key="s" className="td"><Badge tone={s.tone}>{s.label}</Badge></td>,
              <td key="a" className="td whitespace-nowrap">
                {a.status === 'SCHEDULED' && <Button size="sm" variant="danger" onClick={() => setCancelId(a.id)}>إلغاء</Button>}
                {a.status === 'COMPLETED' && a.doctorId && (
                  <Button size="sm" variant="outline" onClick={() => { setStars(5); setComment(''); setRateDoc({ doctorId: a.doctorId, doctor: a.doctor }); }}>
                    قيّم الدكتور ⭐
                  </Button>
                )}
              </td>,
            ];
          }} />
      </div>
      {cancelId && (
        <Modal title="إلغاء الموعد" onClose={() => setCancelId(null)} width={400}>
          <p className="text-sm text-slate-600">سيتم إلغاء موعدك. متأكد؟</p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCancelId(null)}>رجوع</Button>
            <Button variant="danger" onClick={cancel}>تأكيد الإلغاء</Button>
          </div>
        </Modal>
      )}
      {rateDoc && (
        <Modal title={`تقييم د. ${rateDoc.doctor}`} onClose={() => setRateDoc(null)} width={420}>
          <div className="mb-3 text-center">
            {[1, 2, 3, 4, 5].map(i => (
              <button key={i} onClick={() => setStars(i)} className={`text-3xl ${i <= stars ? 'text-amber-400' : 'text-slate-300'}`}>★</button>
            ))}
          </div>
          <input className="inp" placeholder="اكتب تجربتك (اختياري)" value={comment} onChange={e => setComment(e.target.value)} />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRateDoc(null)}>إلغاء</Button>
            <Button className="!bg-emerald-600 hover:!bg-emerald-700" onClick={submitReview}>إرسال التقييم</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
