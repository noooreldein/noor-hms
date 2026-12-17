'use client';
import { useCallback, useEffect, useState } from 'react';
import { Ico } from '@/components/ui/Icon';
import { api, listOf } from '@/lib/client';
import { Table } from '@/components/ui/Table';
import { Button } from '@/components/ui/Button';
import { Badge, statusBadge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { SlotPicker } from '@/components/SlotPicker';
import { useToast } from '@/components/ui/Toast';
import { fmtDateTime } from '@/lib/dates';
import { doctorName } from '@/lib/format';

export default function MyAppointmentsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [queue, setQueue] = useState<any>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [reschedule, setReschedule] = useState<any>(null);
  const [newSlot, setNewSlot] = useState<string | null>(null);
  const [rateDoc, setRateDoc] = useState<any>(null);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const { toast } = useToast();

  const load = useCallback(() => {
    api('/api/patient/appointments').then(r => setRows(listOf(r))).catch(e => toast(e.message, 'err'));
    // the queue answer is one object ({active, position, ahead…}), not a list:
    // passing it through listOf() handed the card an empty array and the
    // patient never saw a position at all
    api('/api/patient/queue').then(r => setQueue(r)).catch(() => {});
  }, [toast]);
  useEffect(load, [load]);

  const upcoming = !!queue?.appointment?.date && new Date(queue.appointment.date).getTime() > Date.now();

  const cancel = async () => {
    try { await api(`/api/patient/appointments/${cancelId}`, { method: 'PATCH' }); toast('تم إلغاء الموعد'); setCancelId(null); load(); }
    catch (e: any) { toast(e.message, 'err'); setCancelId(null); }
  };

  const confirmReschedule = async () => {
    if (!newSlot) { toast('اختر موعداً متاحاً', 'err'); return; }
    try {
      await api(`/api/patient/appointments/${reschedule.id}`, { method: 'PATCH', body: { date: newSlot } });
      toast('تم تأجيل الموعد ✓'); setReschedule(null); setNewSlot(null); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const submitReview = async () => {
    if (!rateDoc?.doctorId) { toast('تعذر تحديد الطبيب — أعد تحميل الصفحة', 'err'); return; }
    try {
      await api('/api/patient/reviews', { method: 'POST', body: { doctorId: rateDoc.doctorId, stars, comment } });
      toast('شكراً لتقييمك'); setRateDoc(null);
    } catch (e: any) { toast(e.message, 'err'); setRateDoc(null); }
  };

  return (
    <>
      <h1 className="mb-6 text-xl font-extrabold">مواعيدي</h1>

      {/* live queue — a position only appears after the clinic marks the arrival */}
      {queue?.active && (
        <div className="card mb-5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-soft">
                {queue.checkedIn ? 'أنت في الطابور الآن' : upcoming ? 'زيارتك القادمة' : 'لا يوجد موعد قادم'}
              </div>
              <div className="text-sm font-bold">{doctorName(queue.appointment.doctor)}</div>
              <div className="text-xs text-soft">
                {/* a slot that has passed is not "the coming visit": while the
                    patient is in the queue the card shows the place, not a
                    clock time from eleven hours ago */}
                {queue.checkedIn || !upcoming ? queue.appointment.clinic : `${queue.appointment.clinic} · ${queue.appointment.dateLabel}`}
              </div>
            </div>
            {queue.checkedIn ? (
              <div className="text-center">
                <div className={`text-2xl font-extrabold tabular-nums ${queue.myTurn ? 'text-primary-700' : 'text-ink'}`}>
                  {queue.myTurn ? 'دورك الآن' : `${queue.position}`}
                </div>
                <div className="text-[11px] text-soft">
                  {queue.myTurn ? 'تفضل بالدخول' : `متقدمك ${queue.ahead} · انتظار ~${queue.estimatedWaitMin} د`}
                </div>
              </div>
            ) : queue.isToday ? (
              <div className="rounded-lg bg-warn-fill px-3 py-2 text-[11px] text-warn-ink">
                لم يتم تسجيل حضورك بعد — سجّل في الاستقبال ليظهر دورك
              </div>
            ) : null}
          </div>
        </div>
      )}

      <div className="card card-body p-0">
        <Table cols={['الموعد', 'الطبيب', 'العيادة', 'الحالة', '']} rows={rows}
          headClasses={['', '', 'hidden sm:table-cell', 'hidden sm:table-cell', '']}
          render={a => {
            const s = statusBadge(a.status);
            return [
              <td key="d" className="td font-mono text-xs">
                {/* two units, each whole: a stacked date and time keeps the column
                    narrow enough that the row's actions stay on a 390 screen */}
                {(() => {
                  const raw = a.dateLabel ?? fmtDateTime(a.date);
                  const m = raw.match(/^(.*?)[\s·]+(\S+\s+\S+)$/);
                  return m
                    ? <><div className="whitespace-nowrap">{m[1]}</div><div className="whitespace-nowrap text-soft">{m[2]}</div></>
                    : <span className="whitespace-nowrap">{raw}</span>;
                })()}
              </td>,
              <td key="dr" className="td font-semibold">{doctorName(a.doctor)}
                <div className="hidden text-[11px] font-normal text-soft sm:block">{a.specialty}</div></td>,
              <td key="c" className="td hidden text-soft sm:table-cell">{a.clinic}</td>,
              // the phone drops the chip rather than the buttons: the actions a row
              // offers already say what state it is in, and a row with no way to
              // postpone or cancel is worse than one without a label
              <td key="s" className="td hidden sm:table-cell"><Badge tone={s.tone} shape={s.shape}>{s.label}</Badge></td>,
              <td key="a" className="td !px-1.5 whitespace-nowrap">
                {a.status === 'SCHEDULED' && <>
                  <Button size="sm" variant="outline" onClick={() => { setNewSlot(null); setReschedule(a); }}>تأجيل</Button>
                  {' '}<Button size="sm" variant="outline" onClick={() => setCancelId(a.id)}>إلغاء</Button>
                </>}
                {a.status === 'COMPLETED' && a.doctorId && (
                  <Button size="sm" variant="outline" onClick={() => { setStars(5); setComment(''); setRateDoc({ doctorId: a.doctorId, doctor: a.doctor }); }}>
                    <Ico name="star" className="h-4 w-4" /> قيّم الدكتور
                  </Button>
                )}
              </td>,
            ];
          }} />
      </div>

      {cancelId && (
        <Modal title="إلغاء الموعد" onClose={() => setCancelId(null)} width={400}>
          <p className="text-sm text-soft">سيتم إلغاء موعدك ويتحرر الموعد لغيره. متأكد؟</p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCancelId(null)}>رجوع</Button>
            <Button variant="danger" onClick={cancel}>تأكيد الإلغاء</Button>
          </div>
        </Modal>
      )}

      {reschedule && (
        <Modal title="تأجيل الموعد" onClose={() => { setReschedule(null); setNewSlot(null); }} width={480}>
          <div className="mb-3 rounded-lg bg-canvas p-3 text-xs text-soft">
            {doctorName(reschedule.doctor)} · {reschedule.clinic} — الموعد الحالي: {reschedule.dateLabel ?? fmtDateTime(reschedule.date)}
            <div className="mt-1 text-soft">
              اختيار موعد جديد ينقل الموعد فعلاً ويفتح القديم لغيره — وليس طلباً يُسجَّل وينتظر.
            </div>
          </div>
          <SlotPicker doctorId={reschedule.doctorId} value={newSlot} onChange={setNewSlot} label="الموعد الجديد" />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setReschedule(null); setNewSlot(null); }}>رجوع</Button>
            <Button disabled={!newSlot} onClick={confirmReschedule}>تأكيد التأجيل</Button>
          </div>
        </Modal>
      )}

      {rateDoc && (
        <Modal title={`تقييم ${doctorName(rateDoc.doctor)}`} onClose={() => setRateDoc(null)} width={420}>
          <div className="mb-3 text-center">
            {[1, 2, 3, 4, 5].map(i => (
              <button key={i} onClick={() => setStars(i)} className={i <= stars ? 'text-warn-ink' : 'text-inverse-muted'}><Ico name="star" filled={i <= stars} className="h-8 w-8" /></button>
            ))}
          </div>
          <input className="inp" placeholder="اكتب تجربتك (اختياري)" value={comment} onChange={e => setComment(e.target.value)} />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRateDoc(null)}>إلغاء</Button>
            <Button className="!bg-primary hover:!bg-primary" onClick={submitReview}>إرسال التقييم</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
