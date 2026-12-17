'use client';
import { useCallback, useEffect, useState } from 'react';
import { Ico } from '@/components/ui/Icon';
import { api, listOf } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { SearchBox } from '@/components/ui/SearchBox';
import { SlotPicker } from '@/components/SlotPicker';
import { useToast } from '@/components/ui/Toast';
import { fmtEGP } from '@/lib/money';
import { doctorName } from '@/lib/format';

const Stars = ({ rating, count }: { rating: number; count: number }) => {
  // no reviews is not a rating of zero: five hollow stars say «this doctor was rated and did
  // badly», which is the opposite of what nobody having rated him means
  if (!count) return <span className="text-[11px] font-semibold text-soft">جديد</span>;
  return (
    <span className="flex items-center gap-1" title={`${rating} من 5`}>
      <span className="flex items-center text-warn-ink">
        {[1, 2, 3, 4, 5].map(i => <Ico key={i} name="star" filled={i <= Math.round(rating)} className="h-3.5 w-3.5" />)}
      </span>
      <span className="text-[11px] font-semibold text-soft tabular-nums">{rating.toFixed(1)}</span>
      <span className="text-[11px] text-soft">({count})</span>
    </span>
  );
};

export default function BrowseDoctorsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [book, setBook] = useState<any>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const { toast } = useToast();

  const load = useCallback(() => {
    api(`/api/public/doctors?${new URLSearchParams({ ...(q && { q }), ...(specialty && { specialty }) })}`)
      .then(r => setRows(listOf(r))).catch(e => toast(e.message, 'err'));
  }, [q, specialty, toast]);
  useEffect(load, [load]);

  const submitBooking = async () => {
    if (!slot) { toast('اختر موعداً متاحاً', 'err'); return; }
    try {
      const res = await api('/api/patient/appointments', {
        method: 'POST', body: { doctorId: book.id, date: slot, reason },
      });
      toast('تم تأكيد الحجز ✓ — سجّل دخول لمتابعة مواعيدك ورسائلك');
      setBook(null);
      // if not logged in as patient, API returned 401 → handled below
      if (res?.threadId) location.href = '/patient/appointments';
    } catch (e: any) {
      if (e.message.includes('سجل دخول')) {
        toast('سجل دخول أولاً لإتمام الحجز', 'err');
        location.href = '/patient/login';
      } else toast(e.message, 'err');
    }
  };

  const specialties = [...new Set(rows.map(r => r.specialty))];

  return (
    <>
      <div className="mb-6">
        <h1 className="text-xl font-extrabold">ابحث عن دكتور واحجز أونلاين</h1>
        <div className="text-xs text-soft">تقييمات من مرضى فعليين — والحجز يتأكد فوراً</div>
      </div>

      <div className="mb-5 flex flex-wrap gap-3">
        <SearchBox value={q} onChange={setQ} placeholder="اسم الدكتور أو تخصصه..." />
        <select className="inp max-w-44" value={specialty} onChange={e => setSpecialty(e.target.value)}>
          <option value="">كل التخصصات</option>
          {specialties.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {specialties.length > 1 && (
        <div className="mb-5 flex flex-wrap gap-2">
          {specialties.slice(0, 8).map(sp => (
            <button key={sp} onClick={() => setSpecialty(specialty === sp ? '' : sp)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${specialty === sp ? 'bg-primary text-primary-ink shadow-sm' : 'bg-surface text-soft border border-line hover:border-primary hover:text-primary-text'}`}>
              {sp}
            </button>
          ))}
        </div>
      )}

      <div className="mb-3 text-xs font-semibold text-soft">{rows.length} دكتور متاح للحجز</div>

      <div className="grid gap-4">
        {rows.map(d => (
          <div key={d.id} className="card group flex flex-col gap-4 p-5 transition hover:shadow-md sm:flex-row sm:items-center">
            <div className="flex min-w-0 items-center gap-4">
              <div className="relative">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-ok to-primary-text text-xl font-extrabold text-primary-ink shadow-sm">
                  {doctorName(d.name).replace('د. ', '').charAt(0)}
                </div>
                <span className="absolute -bottom-1 -start-1 flex h-5 w-5 items-center justify-center rounded-full bg-primary-soft ring-2 ring-line">
                  <span className="h-2 w-2 rounded-full bg-primary" />
                </span>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-base font-bold">{d.name}</span>
                  <span className="badge bg-primary-soft text-primary-text">متاح</span>
                </div>
                <div className="mt-0.5 text-xs font-semibold text-primary-text">{d.specialty}</div>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-soft">
                  <Stars rating={d.rating} count={d.reviewsCount} />
                  <span className="text-inverse-muted">|</span>
                  <span className="flex items-center gap-1 truncate"><Ico name="hospital" className="h-4 w-4" /> {d.clinic}{d.address ? ` — ${d.address}` : ''}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 border-line pt-3 sm:ms-auto sm:flex-col sm:items-end sm:border-s sm:border-s-slate-100 sm:pt-0 sm:pe-2">
              <div className="text-end">
                {/* the number carries the weight; the unit is a step down, because at the same
                    size the م's baseline reads as a line through the figure */}
                <div className="text-lg font-extrabold text-ink">
                  {d.feeMinor
                    ? <><span style={{ unicodeBidi: 'isolate' }}>{fmtEGP(d.feeMinor).split('\u00a0')[0]}</span>{' '}
                        <span className="text-[11px] font-semibold text-soft" style={{ unicodeBidi: 'isolate' }}>ج.م</span></>
                    : '—'}
                </div>
                {/* the unit belongs to the number above it; this line says what is being charged */}
                <div className="text-[10px] text-soft">سعر الكشف</div>
              </div>
              {/* one row of a list, not the screen's single primary action: eleven filled accent
                  buttons down a directory read as eleven equal primaries and none of them leads */}
              <Button variant="outline" size="sm" className="shrink-0 sm:px-6" onClick={() => {
                setSlot(null); setReason('');
                setBook(d);
              }}>احجز الآن</Button>
            </div>
          </div>
        ))}
        {!rows.length && (
          <div className="card flex flex-col items-center gap-2 p-12 text-center">
            <div className="flex justify-center text-soft"><Ico name="search" className="h-9 w-9" /></div>
            <div className="text-sm font-bold text-ink">لا نتائج مطابقة</div>
            <div className="text-xs text-soft">جرّب كلمة بحث أخرى أو غيّر التخصص</div>
          </div>
        )}
      </div>

      {book && (
        <Modal title={`حجز مع ${book.name}`} onClose={() => setBook(null)}>
          <div className="mb-3 rounded-lg bg-canvas p-3 text-xs text-soft">
            {book.clinic} · {book.specialty} · كشف {fmtEGP(book.feeMinor)}
          </div>
          <SlotPicker doctorId={book.id} value={slot} onChange={setSlot} />
          <label className="field-label mt-2">سبب الزيارة (اختياري)</label>
          <input className="inp" value={reason} onChange={e => setReason(e.target.value)} />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setBook(null)}>إلغاء</Button>
            <Button className="!bg-primary hover:!bg-primary" disabled={!slot} onClick={submitBooking}>تأكيد الحجز</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
