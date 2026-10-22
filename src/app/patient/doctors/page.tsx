'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { SearchBox } from '@/components/ui/SearchBox';
import { useToast } from '@/components/ui/Toast';

const Stars = ({ rating, count }: { rating: number; count: number }) => (
  <span className="text-xs text-amber-500">
    {'★'.repeat(Math.round(rating))}{'☆'.repeat(5 - Math.round(rating))}
    <span className="ms-1 text-slate-500">({count})</span>
  </span>
);

export default function BrowseDoctorsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [book, setBook] = useState<any>(null);
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const { toast } = useToast();

  const load = useCallback(() => {
    api(`/api/public/doctors?${new URLSearchParams({ ...(q && { q }), ...(specialty && { specialty }) })}`)
      .then(setRows).catch(e => toast(e.message, 'err'));
  }, [q, specialty, toast]);
  useEffect(load, [load]);

  const submitBooking = async () => {
    try {
      const res = await api('/api/patient/appointments', {
        method: 'POST', body: { doctorId: book.id, date, reason },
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
      <div className="mb-5">
        <h1 className="text-xl font-extrabold">ابحث عن دكتور واحجز أونلاين</h1>
        <div className="text-xs text-slate-500">تقييمات من مرضى فعليين — والحجز يتأكد فوراً</div>
      </div>
      <div className="mb-4 flex flex-wrap gap-3">
        <SearchBox value={q} onChange={setQ} placeholder="اسم الدكتور أو تخصصه..." />
        <select className="inp max-w-44" value={specialty} onChange={e => setSpecialty(e.target.value)}>
          <option value="">كل التخصصات</option>
          {specialties.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(d => (
          <div key={d.id} className="card p-5">
            <div className="flex items-start justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-lg font-extrabold text-emerald-700">
                {d.name.replace('د. ', '').charAt(0)}
              </div>
              <Stars rating={d.rating} count={d.reviewsCount} />
            </div>
            <div className="mt-3 font-bold">{d.name}</div>
            <div className="text-xs text-slate-500">{d.specialty}</div>
            <div className="mt-2 text-xs text-slate-500">📍 {d.clinic}{d.address ? ` — ${d.address}` : ''}</div>
            <div className="mt-3 flex items-center justify-between">
              <span className="font-mono text-sm font-bold text-emerald-700">{d.fee ? `${d.fee} ج.م` : '—'}</span>
              <Button size="sm" className="!bg-emerald-600 hover:!bg-emerald-700" onClick={() => {
                const dt = new Date(); dt.setDate(dt.getDate() + 1); dt.setHours(10, 0, 0, 0);
                setDate(dt.toISOString().slice(0, 16)); setReason('');
                setBook(d);
              }}>احجز الآن</Button>
            </div>
          </div>
        ))}
        {!rows.length && <div className="card p-10 text-center text-sm text-slate-500 sm:col-span-2 lg:col-span-3">لا نتائج — جرّب كلمة أخرى</div>}
      </div>

      {book && (
        <Modal title={`حجز مع ${book.name}`} onClose={() => setBook(null)}>
          <div className="mb-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            {book.clinic} · {book.specialty} · كشف {book.fee} ج.م
          </div>
          <label className="field-label">الموعد</label>
          <input className="inp" type="datetime-local" value={date} onChange={e => setDate(e.target.value)} />
          <label className="field-label mt-2">سبب الزيارة (اختياري)</label>
          <input className="inp" value={reason} onChange={e => setReason(e.target.value)} />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setBook(null)}>إلغاء</Button>
            <Button className="!bg-emerald-600 hover:!bg-emerald-700" onClick={submitBooking}>تأكيد الحجز</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
