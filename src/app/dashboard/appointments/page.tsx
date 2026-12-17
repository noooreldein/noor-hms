'use client';
import { doctorName } from '@/lib/format';
import { Ico } from '@/components/ui/Icon';
import { fmtEGP } from '@/lib/money';
import { waitingLabel } from '@/lib/waiting';

/** The waiting line for a row, or null when there is nothing worth saying yet. */
const waitingLine = (waiting: any) => (waiting ? waitingLabel(waiting) : null);
import { useCallback, useEffect, useState } from 'react';
import { api, listOf } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Table } from '@/components/ui/Table';
import { RowMenu } from '@/components/ui/RowMenu';
import { Badge, statusBadge } from '@/components/ui/Badge';
import { SlotPicker } from '@/components/SlotPicker';
import { useToast } from '@/components/ui/Toast';
import { fmtDateTime } from '@/lib/dates';
import { DateText } from '@/components/Unit';

const STATUSES = [
  { key: '', label: 'الكل' },
  { key: 'SCHEDULED', label: 'محجوز' },
  { key: 'COMPLETED', label: 'تم' },
  { key: 'CANCELLED', label: 'ملغي' },
  { key: 'NO_SHOW', label: 'لم يحضر' },
];

export default function AppointmentsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [invBusy, setInvBusy] = useState<string | null>(null);
  const [cancelFor, setCancelFor] = useState<any>(null);
  const [status, setStatus] = useState('');
  const [patients, setPatients] = useState<any[]>([]);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [form, setForm] = useState<any>(null);
  const [walkin, setWalkin] = useState<any>(null);
  const [reschedule, setReschedule] = useState<any>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [queueDoctor, setQueueDoctor] = useState('');
  const [queue, setQueue] = useState<any>(null);
  const [move, setMove] = useState<{ id: string; name: string; direction: 'up' | 'down' } | null>(null);
  const [moveReason, setMoveReason] = useState('');
  const [closeDay, setCloseDay] = useState(false);
  const [ctx, setCtx] = useState<any>(null);
  /** What today's patients still owe, summed by the database over the whole day. */
  const [owed, setOwed] = useState<{ owedMinor: number; owingCount: number } | null>(null);
  const { toast } = useToast();

  const load = useCallback(() => {
    api(`/api/appointments${status ? `?status=${status}` : ''}`)
      .then((r: any) => { setRows(listOf(r)); setOwed(r?.summary ?? null); })
      .catch(e => toast(e.message, 'err'));
  }, [status, toast]);
  useEffect(load, [load]);

  useEffect(() => {
    api('/api/patients').then(r => setPatients(listOf(r))).catch(() => {});
    api('/api/doctors').then((raw: any) => { const d = listOf(raw);
      setDoctors(d);
      if (d.length) setQueueDoctor(prev => prev || d[0].id);
    }).catch(() => {});
  }, []);

  const loadQueue = useCallback((doctorId: string) => {
    if (!doctorId) return;
    api(`/api/queue?doctorId=${doctorId}`).then(setQueue).catch(() => setQueue(null));
  }, []);
  useEffect(() => { loadQueue(queueDoctor); }, [queueDoctor, loadQueue]);
  // refresh the queue whenever the list changes (check-in, completion, cancel)
  useEffect(() => { if (queueDoctor) loadQueue(queueDoctor); }, [rows]);

  const openForm = () => {
    if (!patients.length) return toast('أضف مريضاً أولاً', 'err');
    if (!doctors.length) return toast('أضف طبيباً أولاً', 'err');
    setSlot(null);
    setForm({ patientId: patients[0].id, doctorId: doctors[0].id, reason: '' });
  };

  const save = async () => {
    if (!slot) return toast('اختر موعداً متاحاً', 'err');
    try {
      await api('/api/appointments', { method: 'POST', body: { ...form, date: slot } });
      toast('تم حجز الموعد ✓'); setForm(null); setSlot(null); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const confirmReschedule = async () => {
    if (!slot) return toast('اختر موعداً متاحاً', 'err');
    try {
      await api(`/api/appointments/${reschedule.id}`, { method: 'PATCH', body: { date: slot } });
      toast('تم تأجيل الموعد ✓'); setReschedule(null); setSlot(null); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const setSt = async (id: string, s: string) => {
    try { await api(`/api/appointments/${id}`, { method: 'PATCH', body: { status: s } }); load(); }
    catch (e: any) { toast(e.message, 'err'); }
  };

  // the visit already knows the patient, the doctor and the service; the price
  // comes from the price list, so the desk never types money
  const invoiceVisit = async (id: string) => {
    setInvBusy(id);
    try {
      const res = await api<any>(`/api/appointments/${id}/invoice`, { method: 'POST', body: {} });
      toast(`صدرت فاتورة ${res.invoice.number} بمبلغ ${fmtEGP(res.invoice.totalMinor)} ✓`);
      load();
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setInvBusy(null); }
  };

  const checkIn = async (id: string) => {
    try {
      const res = await api<any>(`/api/appointments/${id}/checkin`, { method: 'POST' });
      toast(res.position ? `تم تسجيل الحضور — الدور ${res.position}` : 'تم تسجيل الحضور ✓');
      load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const moveInQueue = async () => {
    if (!move) return;
    if (moveReason.trim().length < 3) return toast('اكتب سبب تغيير الترتيب', 'err');
    try {
      const res = await api<any>('/api/queue/move', {
        method: 'POST',
        body: { appointmentId: move.id, direction: move.direction, reason: moveReason.trim() },
      });
      toast(`بقى الدور ${res.moved?.position} — السبب متسجل على اسمه`);
      setMove(null); setMoveReason(''); loadQueue(queueDoctor);
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const passedLate = (queue?.waitingToArrive ?? []).filter((w: any) => w.slotPassed);
  const stillLate = (queue?.waitingToArrive ?? []).filter((w: any) => !w.slotPassed);

  // what the desk should know before it books this patient again: no-shows on
  // their record and an appointment they already hold on the day being booked
  useEffect(() => {
    const pid = form?.patientId;
    const date = slot;
    if (!pid) { setCtx(null); return; }
    api(`/api/patients/${pid}/booking-context${date ? `?date=${date}` : ''}`)
      .then(setCtx).catch(() => setCtx(null));
  }, [form?.patientId, slot]);

  const closeTheDay = async () => {
    try {
      const res = await api<any>('/api/queue/close', { method: 'POST', body: { doctorId: queueDoctor } });
      toast(res.noShowCount
        ? `قفل رقم ${res.closes} — ${res.noShowCount} موعد تحول إلى «لم يحضر»، و${res.stillLate} ما زال متأخراً`
        : `إغلاق رقم ${res.closes} — لا توجد مواعيد فاتت دون حضور`);
      setCloseDay(false); loadQueue(queueDoctor);
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const saveWalkin = async () => {
    try {
      const res = await api<any>('/api/appointments/walkin', { method: 'POST', body: walkin });
      toast(res.position ? `تمت إضافة الزيارة — الدور ${res.position}` : 'تمت إضافة الزيارة ✓');
      setWalkin(null); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div>
          <h1 className="text-xl font-extrabold">المواعيد</h1>
          <div className="text-xs text-soft">
            {rows.length} موعد
            {owed && owed.owedMinor > 0 && (
              <>
                <span className="mx-1.5 text-line">·</span>
                {/* the number a desk cannot work out by looking: what the people in the list
                    still owe between them. It says «في القائمة», not «اليوم», because the list
                    is whatever the filter shows and a total that claims a day it did not measure
                    is the kind of label this product keeps getting wrong. It is ink, not red:
                    unpaid bills are a normal state of a clinic's list, and red is for the row
                    where somebody has to act — the patient in front of the desk who still owes. */}
                <span className="text-ink">
                  متبقي على {owed.owingCount} زيارة في القائمة: <span className="font-mono font-semibold">{fmtEGP(owed.owedMinor)}</span>
                </span>
              </>
            )}
          </div>
        </div>
        <div className="grow" />
        {STATUSES.map(s => (
          <button key={s.key} onClick={() => setStatus(s.key)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${status === s.key ? 'border-primary-600 bg-primary-50 text-primary-700' : 'border-line bg-surface text-soft'}`}>
            {s.label}
          </button>
        ))}
        <Button variant="outline" onClick={() => {
          if (!patients.length) return toast('أضف مريضاً أولاً', 'err');
          if (!doctors.length) return toast('أضف طبيباً أولاً', 'err');
          setWalkin({ patientId: patients[0].id, doctorId: doctors[0].id, reason: '' });
        }}>زيارة بدون حجز</Button>
        <Button onClick={openForm}>+ موعد جديد</Button>
      </div>

      <div className="card card-body mb-5 p-0">
        <Table cols={['الموعد', 'المريض', 'الطبيب', 'السبب', 'الحالة', 'إجراءات']} rows={rows}
          headClasses={['', '', 'hidden sm:table-cell', 'hidden sm:table-cell', '', '']}
          render={a => {
            const s = statusBadge(a.status);
            return [
              <td key="d" className="td max-w-[86px] font-mono text-[11px] !px-2 sm:!px-3">
                {(() => {
                  const t = a.dateLabel ?? fmtDateTime(a.date);
                  // the date and the time are each one unit: a value with a fixed
                  // internal order must not be handed to a paragraph that can break it
                  // no separator: the two units are stacked, and a dot at the
                  // start of a line reads as a stray rather than as a join
                  const m = t.match(/^(.*?)[\s·]+(\S+\s+\S+)$/);
                  return m
                    ? <><span className="whitespace-nowrap">{m[1]}</span>{' '}<span className="whitespace-nowrap">{m[2]}</span></>
                    : <span className="whitespace-nowrap">{t}</span>;
                })()}
                {a.isWalkIn && <span className="ms-1 text-[10px] text-warn-ink">بدون حجز</span>}
              </td>,
              <td key="p" className="td !px-2 font-semibold sm:!px-3">{a.patient}</td>,
              <td key="dr" className="td hidden text-soft sm:table-cell">{a.doctor}</td>,
              // latin-cells-ignore: Appointment.reason is a sentence the desk typed, not a code
              <td key="r" className="td hidden text-xs text-soft sm:table-cell">{a.reason || '—'}</td>,
              <td key="s" className="td !px-2 sm:!px-3">
                <Badge tone={s.tone} shape={s.shape}>{s.label}</Badge>
                {/* attendance is a moment on the way to «تم», so it reads as a time under
                    the pill rather than spending a column on a cell that is empty on every
                    visit that has not happened yet */}
                {a.checkedInAt && (
                  <div className="mt-1 text-[10px] text-soft">حضر ✓ <DateText value={a.checkedInAt} time /></div>
                )}
                {/* How long this person has been kept waiting, and how late the visit is against
                    the slot it was booked for. It sits under the state because it is what the
                    state means at this moment: «محجوز» plus 25 minutes late is the desk's
                    decision, and it is the number that walks out of the door if nobody reads it.
                    Lateness wins over time-in-room, because that is the decision. */}
                {a.status === 'SCHEDULED' && waitingLine(a.waiting) && (
                  <div className={`mt-0.5 text-[10px] font-semibold ${a.waiting?.lateMinutes >= 15 ? 'text-bad-ink' : 'text-warn-ink'}`}>
                    {waitingLine(a.waiting)}
                  </div>
                )}
                {/* the invoice is what the visit produced, so it sits under the state that
                    produced it — not in the actions column, where it read as a sixth column
                    with no header */}
                {a.status === 'COMPLETED' && a.invoiced && (
                  // the number is a way in, not a label: an invoice a desk cannot open from
                  // the visit that raised it is a dead end on the screen that mentions it
                  <div className="mt-1 text-[10px]">
                    <a href={`/api/invoices/${a.invoiceId}/pdf`} target="_blank" rel="noreferrer"
                      className="text-primary-700 underline decoration-dotted underline-offset-2 hover:text-primary-600">
                      فاتورة <span className="whitespace-nowrap">{a.invoiceNumber}</span>
                    </a>
                    {a.outstandingMinor > 0 && (
                      <div className="mt-0.5 font-semibold text-bad-ink">
                        متبقي <span className="whitespace-nowrap font-mono">{fmtEGP(a.outstandingMinor)}</span>
                      </div>
                    )}
                  </div>
                )}
              </td>,
              <td key="a" className="td !px-2 sm:!px-3">
                {/* desktop: every action inline */}
                <div className="hidden items-center justify-end gap-1.5 whitespace-nowrap sm:flex">
                  {a.status === 'COMPLETED' && !a.invoiced && (
                    <Button size="sm" variant="outline" disabled={invBusy === a.id}
                      onClick={() => invoiceVisit(a.id)}>فاتورة</Button>)}
                  {a.status === 'SCHEDULED' && <>
                    {!a.checkedInAt && <Button size="sm" variant="outline" onClick={() => checkIn(a.id)}>حضور</Button>}
                    <Button size="sm" variant="outline" onClick={() => { setSlot(null); setReschedule(a); }}>تأجيل</Button>
                    <Button size="sm" variant="outline" onClick={() => setSt(a.id, 'COMPLETED')}>تم ✓</Button>
                    <Button size="sm" variant="outline" onClick={() => setSt(a.id, 'NO_SHOW')}>لم يحضر</Button>
                    <Button size="sm" variant="outline" onClick={() => setCancelFor(a)}>إلغاء</Button>
                  </>}
                </div>
                {/* phone: one primary action on the row, the rest behind ⋯ — the
                    row keeps the patient's name, time and state on screen, so a
                    check-in can never be pressed against the wrong person */}
                <div className="flex items-center justify-end gap-1.5 sm:hidden">
                  {a.status === 'SCHEDULED' && (!a.checkedInAt
                    ? <Button size="sm" onClick={() => checkIn(a.id)}>حضور</Button>
                    : <Button size="sm" onClick={() => setSt(a.id, 'COMPLETED')}>تم ✓</Button>)}
                  {a.status === 'COMPLETED' && !a.invoiced &&
                    <Button size="sm" variant="outline" disabled={invBusy === a.id} onClick={() => invoiceVisit(a.id)}>فاتورة</Button>}
                  {/* an invoiced visit keeps its number on the phone too — the desk
                      shows it, and without it the row looks like nothing happened */}

                  {/* the shared menu: role=menu, aria-haspopup, Escape, and focus kept in the
                      right place — the inline copy had none of those */}
                  {a.status === 'SCHEDULED' && (
                    <RowMenu label="إجراءات أكتر" heading={`${a.patient} · ${a.doctor}`} actions={[
                      ...(!a.checkedInAt ? [{ label: 'تم ✓', onClick: () => setSt(a.id, 'COMPLETED') }] : []),
                      { label: 'تأجيل', onClick: () => { setSlot(null); setReschedule(a); } },
                      { label: 'لم يحضر', onClick: () => setSt(a.id, 'NO_SHOW') },
                      { label: 'إلغاء الموعد', dangerous: true, onClick: () => setCancelFor(a) },
                    ]} />
                  )}
                </div>
              </td>,
            ];
          }} />
      </div>

      {/* live queue: arrival order, walk-ins included, no-shows excluded */}
      <div className="card">
        <div className="card-head">
          <h3 className="font-bold">طابور الانتظار الآن</h3>
          <select className="inp max-w-48 !py-1 !text-xs" value={queueDoctor} onChange={e => setQueueDoctor(e.target.value)}>
            {doctors.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <div className="card-body p-0">
          {!queue && <div className="px-5 py-4 text-xs text-soft">اختر طبيباً لعرض الطابور</div>}
          {queue && !queue.queue.length && (
            <div className="px-5 py-4 text-xs text-soft">لا أحد في الانتظار حالياً — يظهر المريض بعد تسجيل حضوره.</div>
          )}
          {queue?.queue.map((q: any) => (
            <div key={q.appointmentId} className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-3 last:border-0 sm:px-5 sm:py-2.5">
              <div className="flex items-center gap-3">
                <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-extrabold ${q.position === 1 ? 'bg-ok text-primary-ink' : 'bg-canvas text-soft'}`}>{q.position}</span>
                <div>
                  <div className="text-sm font-semibold">{q.patientName}
                    {q.isWalkIn && <span className="ms-2 text-[10px] text-warn-ink">بدون حجز</span>}</div>
                  <div className="text-[11px] text-soft">حضر {q.checkedInLabel} · موعده {q.scheduledLabel}</div>
                  {q.moved && (
                    <div className="mt-0.5 text-[10px] text-warn-ink">
                      اتحرك من مكانه{q.movedAtLabel ? ` الساعة ${q.movedAtLabel}` : ''} — {q.movedBy ?? 'الاستقبال'}: {q.moveReason ?? 'بدون سبب مسجل'}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
                <button className="rounded-md border border-line px-3 py-2 text-sm text-soft disabled:opacity-40 sm:px-2 sm:py-1 sm:text-[11px]"
                  disabled={q.position === 1}
                  onClick={() => { setMove({ id: q.appointmentId, name: q.patientName, direction: 'up' }); setMoveReason(''); }}><Ico name="arrowUp" className="h-4 w-4" /></button>
                <button className="rounded-md border border-line px-3 py-2 text-sm text-soft disabled:opacity-40 sm:px-2 sm:py-1 sm:text-[11px]"
                  disabled={q.position === queue.queue.length}
                  onClick={() => { setMove({ id: q.appointmentId, name: q.patientName, direction: 'down' }); setMoveReason(''); }}><Ico name="arrowDown" className="h-4 w-4" /></button>
                <Button size="sm" variant="outline" onClick={() => setSt(q.appointmentId, 'COMPLETED')}>تم ✓</Button>
                <Button size="sm" variant="outline" onClick={() => setSt(q.appointmentId, 'NO_SHOW')}>لم يحضر</Button>
              </div>
            </div>
          ))}
          {!!queue?.moves?.length && (
            <div className="border-t border-line px-5 py-3">
              <div className="mb-2 text-[11px] font-bold text-soft">سجل تحركات الطابور اليوم</div>
              <div className="space-y-2">
                {queue.moves.map((m: any) => (
                  <div key={m.id} className="rounded-lg bg-canvas px-3 py-2 text-[11px] text-ink">
                    <div>
                      <b>{m.atLabel}</b> — {m.movedByName} حرّك <b>{m.patientName}</b> من {m.fromPosition} لـ {m.toPosition}
                      {m.reason ? `: ${m.reason}` : ''}
                    </div>
                    <div className="mt-1 text-soft">
                      الترتيب بعدها: {(m.afterOrder ?? []).map((o: any) => o.patientName).join(' ← ')}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-1 text-[10px] text-soft">
                كل تحريك سطر لوحده — إن أُعيد، يكون تحريكاً آخر بالطريقة نفسها، لا تعديلاً بيمسح الأول.
              </div>
            </div>
          )}

          {!!queue?.waitingToArrive?.length && (
            <div className="border-t border-line px-5 py-3">
              <div className="mb-1 flex items-center justify-between">
                <div className="text-[11px] font-bold text-warn-ink">
                  متأخر عن ميعاده — {queue.waitingToArrive.length} (ما زال في الطابور ومكانه محفوظ)
                </div>
                <Button size="sm" variant="outline" onClick={() => setCloseDay(true)}>
                  {queue.dayClosedAt ? 'إغلاق ثانٍ' : 'أغلق يوم الطبيب'}
                </Button>
              </div>
              {queue.waitingToArrive.map((w: any) => (
                <div key={w.appointmentId} className="flex items-center justify-between py-1 text-xs text-soft">
                  <span>
                    {w.patient} · {w.scheduledFor}
                    {w.slotPassed && <span className="ms-2 text-[10px] text-warn-ink">فات ميعاده</span>}
                  </span>
                  <Button size="sm" variant="outline" onClick={() => checkIn(w.appointmentId)}>جه / تسجيل حضور</Button>
                </div>
              ))}
              <div className="mt-1 text-[10px] text-soft">
                يبقى المتأخر في الطابور ومكانه محفوظ. ولا يتحول أحد إلى «لم يحضر» إلا إذاا الاستقبال يقفل يوم الطبيب.
              </div>
            </div>
          )}

          {!!queue?.noShows?.length && (
            <div className="border-t border-line px-5 py-3">
              <div className="mb-1 text-[11px] font-bold text-soft">
                مواعيد لم تحضر — {queue.noShows.length}
                {queue.dayClosedBy ? ` (يوم ${queue.doctor} اتقفل بواسطة ${queue.dayClosedBy})` : ''}
              </div>
              {queue.noShows.map((w: any) => (
                <div key={w.appointmentId} className="flex items-center justify-between py-1 text-xs text-soft">
                  <span>{w.patient} · {w.scheduledFor}</span>
                  <Button size="sm" variant="outline" onClick={() => checkIn(w.appointmentId)}>جه متأخر</Button>
                </div>
              ))}
              <div className="mt-1 text-[10px] text-soft">
                إن جاء أحد بعد الإغلاق، أعاده «حضر متأخراً» إلى آخر الطابور وسجل أن الغياب قد رُفع — لا شيء يُمحى.
              </div>
            </div>
          )}

          {!!queue?.moves?.length && (
            <div className="border-t border-line px-5 py-3">
              <div className="mb-2 text-[11px] font-bold text-soft">سجل تحركات الطابور اليوم</div>
              <div className="space-y-2">
                {queue.moves.map((m: any) => (
                  <div key={m.id} className="rounded-lg bg-canvas px-3 py-2 text-[11px] text-ink">
                    <div>
                      <b>{m.atLabel}</b> — {m.movedByName} حرّك <b>{m.patientName}</b> من {m.fromPosition} لـ {m.toPosition}
                      {m.reason ? `: ${m.reason}` : ''}
                    </div>
                    <div className="mt-1 text-soft">
                      الترتيب بعدها: {(m.afterOrder ?? []).map((o: any) => o.patientName).join(' ← ')}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-1 text-[10px] text-soft">
                كل تحريك سطر لوحده — إن أُعيد، يكون تحريكاً آخر بالطريقة نفسها، لا تعديلاً بيمسح الأول.
              </div>
            </div>
          )}

        </div>
      </div>

      {cancelFor && (
        <Modal title="إلغاء الموعد" onClose={() => setCancelFor(null)} width={430}>
          <p className="text-sm leading-6">
            هتلغي موعد <b>{cancelFor?.patient}</b> — {cancelFor?.dateLabel ?? (cancelFor ? fmtDateTime(cancelFor.date) : '')} مع {cancelFor?.doctor}.
          </p>
          <p className="mt-2 text-sm leading-6 text-soft">
            يبقى الموعد في السجل «ملغياً» ولا يعود. وإن أراد المريض وقتاً آخر، فذلك حجز جديد.
          </p>
          {/* cancelling a visit that was already billed does not remove the bill: say so
              here, with the number and the amount, before the person presses the button */}
          {cancelFor?.invoiced && (
            <div className="mt-2 rounded-lg bg-warn-fill px-3 py-2 text-[11.5px] leading-6 text-warn-ink">
              الزيارة عليها فاتورة <b className="font-mono">{cancelFor.invoiceNumber}</b>
              {cancelFor.invoiceTotalMinor ? <> بمبلغ <b className="font-mono">{fmtEGP(cancelFor.invoiceTotalMinor)}</b></> : null}
              . لا تُخفى الفاتورة — تتحول إلى قرار يجب حسمه من شاشة الفواتير.
            </div>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button onClick={() => setCancelFor(null)}>اترك الموعد كما هو</Button>
            <Button variant="outline" onClick={async () => { const id = cancelFor?.id; setCancelFor(null); if (id) await setSt(id, 'CANCELLED'); }}>أيوه، الغي الموعد</Button>
          </div>
        </Modal>
      )}

      {closeDay && (
        <Modal title="أغلق يوم الطبيب" onClose={() => setCloseDay(false)} width={440}>
          {passedLate.length === 0 && (
            <div className="mb-2 rounded-lg bg-canvas px-3 py-2 text-[11px] text-soft">
              لا مواعيد فاتت منذ الإغلاق السابق — لا شيء سيتغير.
            </div>
          )}
          {!!queue?.dayCloses?.length && (
            <div className="mb-2 rounded-lg bg-canvas px-3 py-2 text-[11px] text-soft">
              {queue.dayCloses.map((c: any, i: number) => (
                <div key={i}>قفل {i + 1}: {c.at} — {c.by} — {c.noShowCount} موعد</div>
              ))}
              <div className="mt-1 font-bold text-ink">
                إغلاق ثانٍ — {passedLate.length} مواعيد فاتت بعد القفل الأول.
              </div>
            </div>
          )}
          <div className="text-sm text-soft">
            هيتحول <b>{passedLate.length}</b> موعد إلى «مواعيد لم يحضر أصحابها» — من فات ميعادهم ولم يحضروا.
            {stillLate.length > 0 && <> و<b>{stillLate.length}</b> موعد ما زال قادماً اليوم يبقى «متأخراً».</>}
            {' '}وإن جاء أحد بعد ذلك، أعاده «حضر متأخراً» إلى الطابور وسجل أن الغياب قد رُفع.
            <div className="mt-2 font-bold text-ink">لا يُفتح الإغلاق مرة أخرى — يُسجَّل الغياب اليوم.</div>
          </div>
          {passedLate.length > 0 && (
            <div className="mt-2 max-h-40 overflow-auto rounded-lg bg-canvas px-3 py-2 text-[11px] text-soft">
              {passedLate.map((w: any) => <div key={w.appointmentId}>{w.patient} · {w.scheduledFor}</div>)}
            </div>
          )}
          <div className="mt-4 flex justify-end gap-2">
            {/* the safe way out is the primary one: closing the day writes to
                every appointment that passed, so it is a deliberate second press */}
            <Button onClick={() => setCloseDay(false)}>رجوع</Button>
            <Button variant="outline" disabled={passedLate.length === 0} onClick={closeTheDay}>اقفل اليوم</Button>
          </div>
        </Modal>
      )}

      {move && (
        <Modal title={`تغيير الترتيب — ${move.name}`} onClose={() => setMove(null)} width={420}>
          <div className="grid gap-3">
            <div className="text-sm text-soft">
              {move.direction === 'up' ? 'هيتقدم مكان واحد' : 'هيتأخر مكان واحد'} في الطابور، والسبب هيتكتب على اسمه
              ليجد السائل إجابة.
            </div>
            <div><label className="field-label">السبب</label>
              <input className="inp" value={moveReason} onChange={e => setMoveReason(e.target.value)}
                placeholder="حالة طارئة، كبير في السن، استأذن ورجع…" /></div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setMove(null)}>رجوع</Button>
            <Button onClick={moveInQueue}>غيّر الترتيب</Button>
          </div>
        </Modal>
      )}

      {form && (
        <Modal title="حجز موعد" onClose={() => { setForm(null); setSlot(null); }}>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="field-label">المريض</label>
              <select className="inp" value={form.patientId} onChange={e => setForm({ ...form, patientId: e.target.value })}>
                {patients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select></div>
            <div><label className="field-label">الطبيب</label>
              <select className="inp" value={form.doctorId} onChange={e => setForm({ ...form, doctorId: e.target.value })}>
                {doctors.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select></div>
            <div className="col-span-2">
              {!!ctx?.sameDay?.length && (
                <div className="rounded-lg bg-warn-fill px-3 py-2 text-[11px] text-warn-ink">
                  لديه موعد في اليوم نفسه: {ctx.sameDay.map((a: any) => `${a.time} (${a.doctor})`).join(' · ')} — لا مشكلة، لكن اعلم بذلك.
                </div>
              )}
              {!!ctx?.noShows?.length && (
                <div className="text-[11px] text-soft">
                  لم يحضر موعد {ctx.noShows.map((n: any) => `${n.time} · ${n.date}`).join(' · ')}
                </div>
              )}
              <SlotPicker doctorId={form.doctorId} value={slot} onChange={setSlot} label="الموعد المتاح" />
            </div>
            <div className="col-span-2"><label className="field-label">سبب الزيارة</label>
              <input className="inp" value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} /></div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setForm(null); setSlot(null); }}>إلغاء</Button>
            <Button disabled={!slot} onClick={save}>حجز</Button>
          </div>
        </Modal>
      )}

      {reschedule && (
        <Modal title="تأجيل الموعد" onClose={() => { setReschedule(null); setSlot(null); }} width={480}>
          <div className="mb-3 rounded-lg bg-canvas p-3 text-xs text-soft">
            {reschedule.patient} · {doctorName(reschedule.doctor)} — الحالي: {reschedule.dateLabel ?? fmtDateTime(reschedule.date)}
          </div>
          <SlotPicker doctorId={reschedule.doctorId} value={slot} onChange={setSlot} label="الموعد الجديد" />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setReschedule(null); setSlot(null); }}>رجوع</Button>
            <Button disabled={!slot} onClick={confirmReschedule}>تأكيد التأجيل</Button>
          </div>
        </Modal>
      )}

      {walkin && (
        <Modal title="زيارة بدون حجز" onClose={() => setWalkin(null)} width={460}>
          <p className="mb-3 text-xs text-soft">تُسجَّل الزيارة في الطابور من الآن، بدون موعد مسبق.</p>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="field-label">المريض</label>
              <select className="inp" value={walkin.patientId} onChange={e => setWalkin({ ...walkin, patientId: e.target.value })}>
                {patients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select></div>
            <div><label className="field-label">الطبيب</label>
              <select className="inp" value={walkin.doctorId} onChange={e => setWalkin({ ...walkin, doctorId: e.target.value })}>
                {doctors.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select></div>
            <div className="col-span-2"><label className="field-label">السبب (اختياري)</label>
              <input className="inp" value={walkin.reason} onChange={e => setWalkin({ ...walkin, reason: e.target.value })} /></div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setWalkin(null)}>إلغاء</Button>
            <Button onClick={saveWalkin}>إضافة للطابور</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
