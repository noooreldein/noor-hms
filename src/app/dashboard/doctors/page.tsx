'use client';
import { useCallback, useEffect, useState } from 'react';
import { Phone } from '@/components/Phone';
import { Ico } from '@/components/ui/Icon';
import { api, listOf } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import { WorkingHoursEditor, HourRange } from '@/components/WorkingHoursEditor';
import { useToast } from '@/components/ui/Toast';
import { fmtEGP, readAmount } from '@/lib/money';
import { DateField } from '@/components/ui/DateField';
import { fmtDate } from '@/lib/dates';
import { DateText } from '@/components/Unit';

const empty = { name: '', specialty: '', phone: '', fee: 0, slotMinutes: 20 };

/** What each category is called on screen. */
const CATEGORY_LABEL: Record<string, string> = {
  CONSULTATION: 'كشف', PROCEDURE: 'إجراء', LAB: 'تحاليل', OTHER: 'أخرى',
};

export default function DoctorsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState<any>(null);
  const [delId, setDelId] = useState<any>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [hoursFor, setHoursFor] = useState<any>(null);
  const [ranges, setRanges] = useState<HourRange[]>([]);
  const [timeOff, setTimeOff] = useState<any[]>([]);
  const [shareFor, setShareFor] = useState<any>(null);
  const [shareData, setShareData] = useState<any>(null);
  const [offConflict, setOffConflict] = useState<{ body: any; conflicts: { id: string; patient: string; time: string; online?: boolean }[] } | null>(null);
  const [offForm, setOffForm] = useState<any>({ date: '', from: '', to: '', reason: '' });
  const { toast } = useToast();

  const load = useCallback(() => {
    api('/api/doctors').then(r => setRows(listOf(r))).catch(e => toast(e.message, 'err'));
  }, [toast]);
  useEffect(load, [load]);

  // The row worth opening comes first. Sorted by when the doctor was added, the roster
  // put whoever was entered last at the top, and the statement that opens from that row
  // was a page of zeros as often as not — a demonstration of nothing, shown to the one
  // person who needed to read a real figure.
  const roster = [...rows].sort((a, b) =>
    (b.visitsThisMonth ?? 0) - (a.visitsThisMonth ?? 0) || String(a.name).localeCompare(String(b.name), 'ar'));

  const save = async () => {
    const body: any = { ...form };
    if (form.sharePercent !== undefined) {
      const pct = Number(String(form.sharePercent).replace(/[^\d.]/g, ''));
      body.shareBp = Number.isFinite(pct) ? Math.round(pct * 100) : 0;
      delete body.sharePercent;
    }
    if (form.visitFee !== undefined) {
      const fee = readAmount(form.visitFee);
      body.visitFeeMinor = fee.ok ? fee.minor : 0;
      delete body.visitFee;
    }
    try {
      if (form.id) await api(`/api/doctors/${form.id}`, { method: 'PATCH', body });
      else await api('/api/doctors', { method: 'POST', body });
      toast('تم حفظ الطبيب ✓'); setForm(null); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const openShare = async (doctor: any) => {
    setShareFor(doctor);
    setShareData(null);
    try {
      const res = await api<any>(`/api/doctors/${doctor.id}/share`);
      setShareData(res);
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const loadShareMonth = async (monthOffset = 0) => {
    if (!shareFor) return;
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
    const to = new Date(now.getFullYear(), now.getMonth() + monthOffset + 1, 1);
    try {
      setShareData(await api<any>(`/api/doctors/${shareFor.id}/share?from=${from.toISOString()}&to=${to.toISOString()}`));
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const raisePayout = async () => {
    if (!shareFor) return;
    try {
      const now = new Date();
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      const to = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      await api(`/api/doctors/${shareFor.id}/payouts`, {
        method: 'POST', body: { periodStart: from.toISOString(), periodEnd: to.toISOString() },
      });
      toast('اتعمل المستخلص ✓');
      const res = await api<any>(`/api/doctors/${shareFor.id}/share`);
      setShareData(res);
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const payOut = async (id: string) => {
    try {
      await api(`/api/payouts/${id}/pay`, { method: 'POST', body: {} });
      toast('اتصرف المستخلص ✓');
      if (shareFor) setShareData(await api<any>(`/api/doctors/${shareFor.id}/share`));
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const openHours = async (doctor: any) => {
    setHoursFor(doctor);
    setOffForm({ date: '', from: '', to: '', reason: '' });
    try {
      const [h, t] = await Promise.all([
        api<any>(`/api/doctors/${doctor.id}/hours`),
        api<any[]>(`/api/doctors/${doctor.id}/time-off`),
      ]);
      setRanges(h.hours.map((x: any) => ({ weekday: x.weekday, startMinute: x.startMinute, endMinute: x.endMinute })));
      setTimeOff(t);
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const saveHours = async () => {
    try {
      await api(`/api/doctors/${hoursFor.id}/hours`, { method: 'PUT', body: { ranges } });
      toast('تم حفظ مواعيد العمل ✓');
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const addTimeOff = async (force = false) => {
    const wholeDay = !offForm.from || !offForm.to;
    const body = wholeDay
      ? { date: offForm.date, reason: offForm.reason }
      : { date: offForm.date, startMinute: toMin(offForm.from), endMinute: toMin(offForm.to), reason: offForm.reason };
    try {
      await api(`/api/doctors/${hoursFor.id}/time-off`, { method: 'POST', body: force ? { ...body, force: true } : body });
      setOffForm({ date: '', from: '', to: '', reason: '' });
      setOffConflict(null);
      const t = await api<any[]>(`/api/doctors/${hoursFor.id}/time-off`);
      setTimeOff(t);
      toast('تم تسجيل الإجازة ✓');
    } catch (e: any) {
      // the day is not empty: show who is booked, then let the desk decide
      if (e?.data?.conflicts?.length) { setOffConflict({ body, conflicts: e.data.conflicts }); return; }
      toast(e.message, 'err');
    }
  };

  const removeTimeOff = async (id: string) => {
    try {
      await api(`/api/doctors/${hoursFor.id}/time-off/${id}`, { method: 'DELETE' });
      setTimeOff(prev => prev.filter(x => x.id !== id));
      toast('تم حذف الإجازة');
    } catch (e: any) { toast(e.message, 'err'); }
  };

  return (
    <>
      <div className="mb-4 flex items-center gap-3">
        <div>
          <h1 className="text-xl font-extrabold">الأطباء</h1>
          <div className="text-xs text-soft">أطباء العيادة — بدون حد أقصى</div>
        </div>
        <div className="grow" />
        <Button onClick={() => setForm({ ...empty })}>+ طبيب جديد</Button>
      </div>
      {/* A list, not a card grid: three cards in a void told a clinic owner
          nothing about money, and the statement was a button that hid it. The row
          carries the figures and the statement opens from the row it belongs to. */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr>
              <th className="th text-start">الطبيب</th>
              <th className="th text-start">التخصص</th>
              <th className="th text-start">زيارات الشهر</th>
              <th className="th text-start">الكشف</th>
              <th className="th text-start">مدة الكشف</th>
              <th className="th text-start">الاتفاق</th>
              <th className="th text-start">الهاتف</th>
              <th className="th text-start"> </th>
            </tr></thead>
            <tbody>
              {roster.map(d => (
                <tr key={d.id} className="group">
                  <td className="td">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-xs font-extrabold text-primary-text">
                        {d.name.replace('د. ', '').charAt(0)}
                      </span>
                      <span className="whitespace-nowrap font-semibold">{d.name}</span>
                    </div>
                  </td>
                  <td className="td"><Badge tone="primary">{d.specialty}</Badge></td>
                  <td className="td whitespace-nowrap font-mono text-xs">
                    {d.visitsThisMonth ? d.visitsThisMonth : <span className="text-soft">—</span>}
                  </td>
                  <td className="td font-mono text-xs whitespace-nowrap">{fmtEGP(d.feeMinor)}</td>
                  <td className="td whitespace-nowrap text-soft">{d.slotMinutes ?? 20} دقيقة</td>
                  <td className="td whitespace-nowrap text-xs text-soft">
                    {/* the contract at a glance: a manager reading a roster wants
                        to know what each doctor is on, not only their fee */}
                    {d.shareBp || d.visitFeeMinor
                      ? <span className="font-mono">{[d.shareBp ? `${(d.shareBp / 100).toFixed(0)}%` : null, d.visitFeeMinor ? `${fmtEGP(d.visitFeeMinor)} لكل زيارة` : null].filter(Boolean).join(' + ')}</span>
                      : <span className="text-soft">افتراضي</span>}
                  </td>
                  <td className="td font-mono text-xs text-soft"><Phone value={d.phone || '—'} /></td>
                  <td className="td">
                    <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                      <Button size="sm" variant="outline" onClick={() => openShare(d)}>المستخلص</Button>
                      <Button size="sm" variant="outline" onClick={() => openHours(d)}>مواعيد العمل</Button>
                      <Button size="sm" variant="outline"
                        onClick={() => setForm({ ...empty, ...d, sharePercent: d.shareBp ? String(d.shareBp / 100) : '', visitFee: d.visitFeeMinor ? String(d.visitFeeMinor / 100) : '' })}>تعديل</Button>
                      <div className="relative">
                        <button aria-label="إجراءات أكتر" onClick={() => setMenuFor(menuFor === d.id ? null : d.id)}
                          className="rounded-lg border border-line bg-surface px-2.5 py-1 text-sm leading-6 text-soft"><Ico name="more" className="h-4 w-4" /></button>
                        {menuFor === d.id && (<>
                          <div className="fixed inset-0 z-40" onClick={() => setMenuFor(null)} />
                          <div className="absolute end-0 top-full z-50 mt-1 w-36 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-float">
                            <button className="block w-full px-3 py-2 text-start text-xs text-bad-ink hover:bg-bad-fill" onClick={() => { setMenuFor(null); setDelId(d); }}>حذف {d.name}</button>
                          </div>
                        </>)}
                      </div>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && <div className="p-10 text-center text-sm text-soft">لا أطباء بعد — أضف طبيبك الأول</div>}
      </div>

      {form && (
        <Modal title={form.id ? 'تعديل طبيب' : 'طبيب جديد'} onClose={() => setForm(null)}>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2"><label className="field-label">الاسم *</label>
              <input className="inp" placeholder="د. ..." value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
            <div><label className="field-label">التخصص *</label>
              <input className="inp" value={form.specialty} onChange={e => setForm({ ...form, specialty: e.target.value })} /></div>
            <div><label className="field-label">الهاتف</label>
              <input className="inp" dir="ltr" value={form.phone ?? ''} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
            <div><label className="field-label">سعر الكشف</label>
              <input className="inp" dir="ltr" inputMode="decimal" placeholder="0.00" value={form.fee}
                onChange={e => setForm({ ...form, fee: e.target.value })} /></div>
            <div><label className="field-label">مدة الكشف (دقيقة)</label>
              <input className="inp" type="number" min={5} max={480} value={form.slotMinutes ?? 20}
                onChange={e => setForm({ ...form, slotMinutes: Number(e.target.value) })} /></div>
            <div><label className="field-label">نسبة الطبيب من المحصل (%)</label>
              <input className="inp" dir="ltr" inputMode="decimal" placeholder="0"
                value={form.sharePercent ?? ''} onChange={e => setForm({ ...form, sharePercent: e.target.value })} /></div>
            <div><label className="field-label">رسم لكل زيارة</label>
              <input className="inp" dir="ltr" inputMode="decimal" placeholder="0.00"
                value={form.visitFee ?? ''} onChange={e => setForm({ ...form, visitFee: e.target.value })} /></div>
          </div>
          <div className="mt-2 text-[11px] text-soft">
            المستخلص = النسبة من الكاش المتحصل + الرسم × الزيارات المكتملة. سيبه صفر لو الطبيب على راتب.
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setForm(null)}>إلغاء</Button>
            <Button onClick={save}>حفظ</Button>
          </div>
        </Modal>
      )}

      {hoursFor && (
        <Modal title={`مواعيد عمل ${hoursFor.name}`} onClose={() => setHoursFor(null)} width={620}>
          <p className="mb-3 rounded-lg bg-canvas px-3 py-2 text-[11px] text-soft">
            اترك الأيام فارغة لاستخدام مواعيد العيادة الافتراضية. يمكن إضافة أكثر من فترة في اليوم (صباحي ومسائي)، والفواصل بين الفترات تُحسب كراحة.
          </p>
          <WorkingHoursEditor ranges={ranges} onChange={setRanges} />
          <div className="mt-3 flex justify-end">
            <Button size="sm" onClick={saveHours}>حفظ المواعيد</Button>
          </div>

          <div className="mt-5 border-t border-line pt-4">
            <div className="mb-2 text-sm font-bold">أيام الإجازة والإغلاق</div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="field-label">التاريخ</label>
                <DateField value={offForm.date} onChange={iso => setOffForm({ ...offForm, date: iso })} /></div>
              <div><label className="field-label">السبب (اختياري)</label>
                <input className="inp" value={offForm.reason} onChange={e => setOffForm({ ...offForm, reason: e.target.value })} /></div>
              <div><label className="field-label">من (اتركه فارغاً ليوم كامل)</label>
                <input className="inp" type="time" value={offForm.from} onChange={e => setOffForm({ ...offForm, from: e.target.value })} /></div>
              <div><label className="field-label">إلى</label>
                <input className="inp" type="time" value={offForm.to} onChange={e => setOffForm({ ...offForm, to: e.target.value })} /></div>
            </div>
            <div className="mt-2 flex justify-end">
              <Button size="sm" variant="outline" disabled={!offForm.date} onClick={() => addTimeOff()}>إضافة إجازة</Button>
            </div>
            <div className="mt-2">
              {!timeOff.length && <div className="text-[11px] text-soft">لا إجازات مسجلة</div>}
              {timeOff.map((t: any) => (
                <div key={t.id} className="border-b border-line py-1.5 text-xs last:border-0">
                <div className="flex items-center justify-between">
                  <span className="font-mono"><DateText value={t.date} />
                    <span className="ms-2 text-soft">
                      {t.startMinute == null ? 'يوم كامل' : `${fromMin(t.startMinute)} إلى ${fromMin(t.endMinute)}`}
                    </span>
                    {/* latin-cells-ignore: a time-off reason is a sentence the doctor typed */}
                    {t.reason && <span className="ms-2 text-soft">{t.reason}</span>}
                  </span>
                  <button className="text-soft hover:text-bad-ink" onClick={() => removeTimeOff(t.id)}><Ico name="close" className="h-4 w-4" /></button>
                </div>
                {!!t.stranded?.length && (
                  <div className="mt-1 rounded-lg bg-bad-fill px-2 py-1.5">
                    <div className="font-bold text-bad-ink">
                      {t.stranded.length} موعد يحتاج تأجيلاً في هذا اليوم
                    </div>
                    <div className="mt-0.5 text-bad-ink/80">
                      {t.stranded.map((a: any) => `${a.patient}${a.online ? ' (أونلاين)' : ''} ${a.time}`).join(' · ')}
                    </div>
                  </div>
                )}
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {offConflict && (
        <Modal title="المواعيد المتعارضة مع الإجازة" onClose={() => setOffConflict(null)} width={520}>
          <p className="text-sm text-soft">
            في {offConflict?.conflicts.length} موعد محجوز في الوقت ده. لو سجلت الإجازة هيفضلوا محجوزين
            وتحتاج إلى تأجيل أو إلغاء من صفحة المواعيد.
          </p>
          <div className="mt-3 max-h-64 overflow-y-auto rounded-xl border border-line">
            {offConflict?.conflicts.map(c => (
              <div key={c.id} className="flex items-center justify-between border-b border-line px-3 py-2 text-sm last:border-0">
                <span className="font-semibold">
                  {c.patient}
                  {c.online && <span className="ms-2 rounded bg-primary-50 px-1.5 py-0.5 text-[10px] font-bold text-primary-700">أونلاين</span>}
                </span>
                <span className="font-mono text-xs text-soft">{c.time}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            {/* the safe way out is the default: stranding seven patients has to
                be the deliberate click, not the one an enter key lands on */}
            <Button variant="danger" onClick={() => addTimeOff(true)}>سجّل الإجازة أيضاً</Button>
            <Button onClick={() => setOffConflict(null)} autoFocus>رجوع</Button>
          </div>
        </Modal>
      )}

      {shareFor && (
        <Modal title={`مستخلص ${shareFor.name}`} onClose={() => { setShareFor(null); setShareData(null); }} width={560}>
          {!shareData ? <div className="text-sm text-soft">جاري الحساب...</div> : (
            <>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><div className="text-xs text-soft">متحصل الشهر</div><div className="font-mono font-bold">{fmtEGP(shareData.summary.baseMinor)}</div></div>
                <div><div className="text-xs text-soft">زيارات مكتملة</div><div className="font-mono font-bold">{shareData.summary.visits}</div></div>
                {/* These two are the FALLBACK, not the rule that priced this
                    payout: this clinic sets a rate per category, and the global
                    default is what a category with no rate of its own would use.
                    Labelled as such, because a 0% here above a payout built from
                    category rows reads as a broken calculation. */}
                <div>
                  <div className="text-xs text-soft">النسبة الافتراضية</div>
                  <div className="text-[10px] text-soft">للفئات التي لا نسبة مسجلة لها</div>
                  <div className="font-mono font-bold">{(shareData.summary.shareBp / 100).toFixed(2)}%</div>
                </div>
                <div>
                  <div className="text-xs text-soft">رسم افتراضي لكل زيارة (إن لم يكن للفئة رسم)</div>
                  <div className="font-mono font-bold">{fmtEGP(shareData.summary.visitFeeMinor)}</div>
                </div>
              </div>
              {/* A doctor with nothing in the period greets the reader with six zeros, and
                  zeros look like a broken calculation rather than an empty month. Say which
                  one it is, and point at the month that has figures. */}
              {shareData.summary.visits === 0 && shareData.summary.baseMinor === 0 && !(shareData.summary.breakdown ?? []).length && (
                <div className="mt-3 rounded-xl bg-canvas px-3 py-2 text-xs text-soft">
                  لا زيارات مكتملة ولا تحصيل للطبيب في هذه الفترة، فالأرقام أعلاه كلها صفر — الحساب سليم والفترة هي الفاضية.
                  اختر «الشهر الماضي»، أو افتح مستخلص طبيب آخر من القائمة — الزيارات مكتوبة جنب كل طبيب.
                </div>
              )}
              <div className="mt-3 rounded-xl bg-canvas px-3 py-2 text-sm">
                المستحق: <span className="font-mono font-bold">{fmtEGP(shareData.summary.shareMinor)}</span>
                {/* The working printed here must be the working the calculation
                    did. When the payout is priced per category, that is what the
                    breakdown below says — so this line points at it instead of
                    substituting the global defaults into a sum they never entered. */}
                <span className="ms-2 text-xs text-soft">
                  {shareData.summary.breakdown?.length
                    ? `محسوب على ${shareData.summary.breakdown.length} فئة — التفصيل تحت`
                    : `(${(shareData.summary.shareBp / 100).toFixed(0)}% من ${fmtEGP(shareData.summary.baseMinor)} + ${fmtEGP(shareData.summary.visitFeeMinor)} × ${shareData.summary.visits})`}
                </span>
                {!!shareData.summary.breakdown?.some((r: any) => !r.shareBp && !r.visitFeeMinor) && (
                  <div className="mt-1 rounded-lg bg-warn-fill px-2 py-1 text-[11px] text-warn-ink">
                    توجد فئة بلا نسبة ولا رسم بعد — لا تُحتسب في المستخلص حتى تتسجل.
                  </div>
                )}
                {/* an owner who assumed «invoiced» would read the figure as wrong
                    rather than as a different definition, so the definition is here */}
                <div className="mt-1 text-[11px] text-soft">
                  الأساس هو النقد المحصَّل فعلاً على زيارات الطبيب، لا إجمالي الفواتير.
                </div>
              </div>
              {!!shareData.summary.breakdown?.length && (
                <div className="mt-3">
                  <div className="mb-1 text-xs font-bold text-soft">تفصيل الفئات</div>
                  {/* three numbers a row, two of them added and one the base they were
                      taken from: without headers «1,194 + 460 = 3,980» is the reading a
                      person makes, and it is the wrong one */}
                  <div className="flex items-center justify-between border-b border-line pb-1 text-[10px] text-soft">
                    <span>الفئة</span>
                    <span>النسبة + الرسم</span>
                    <span>إجمالي الكشف</span>
                    <span>المستحق</span>
                  </div>
                  {shareData.summary.breakdown.map((row: any) => (
                    <div key={row.category} className="flex items-center justify-between border-b border-line py-1 text-xs last:border-0">
                      <span className="font-semibold">{CATEGORY_LABEL[row.category] ?? row.category}</span>
                      {/* the two components, computed, not the rule that produced them:
                          «30% + 20.00 × 23» cannot be checked without a calculator, and a
                          payout row that a reader has to trust is a payout row nobody audits */}
                      <span className="font-mono text-soft"
                        title={`${(row.shareBp / 100).toFixed(0)}% من ${fmtEGP(row.baseMinor)} + ${fmtEGP(row.visitFeeMinor)} × ${row.visits} زيارة`}>
                        {fmtEGP(Math.round((row.baseMinor * row.shareBp) / 10_000))} + {fmtEGP(row.visitFeeMinor * row.visits)}
                      </span>
                      <span className="font-mono">{fmtEGP(row.baseMinor)}</span>
                      <span className="font-mono font-bold">{fmtEGP(row.shareMinor)}</span>
                    </div>
                  ))}
                  {/* the notes that took money back, one line each: a doctor asking why his
                      number is smaller gets the document number, the invoice and the amount */}
                  {(shareData.summary.creditLines ?? []).map((line: any, i: number) => (
                    <div key={`${line.noteNumber}-${line.category}-${i}`} className="flex items-center justify-between border-b border-line py-1 text-xs">
                      <span className="font-semibold text-bad-ink">إشعار دائن {line.noteNumber}</span>
                      <span className="font-mono text-soft">{line.invoiceNumber}</span>
                      {/* parentheses, not a leading minus: a minus in front of a number in an
                          RTL line can render at the trailing edge, and red cannot carry a sign
                          in black and white or for a reader who cannot see the colour */}
                      <span className="font-mono text-soft">({fmtEGP(line.amountMinor)})</span>
                      <span className="font-mono font-bold text-bad-ink">({fmtEGP(line.shareMinor)})</span>
                    </div>
                  ))}
                  {(shareData.summary.creditLines ?? []).length > 0 && (
                    <div className="mt-1 text-[11px] text-soft">
                      هذه الإشعارات ترد مبلغاً حُصِّل على زيارة أُلغيت، فيقل المستحق بنسبتها — لا النسبة التي تغيرت.
                    </div>
                  )}
                  {/* the period moved after its statement was raised: say so, and say that the
                      payout itself is a snapshot, or a reader sees a number they remember and
                      has nothing to explain it */}
                  {shareData.summary.changedAfterPayout && (
                    <div className="mt-2 rounded-lg bg-warn-fill px-3 py-2 text-[11.5px] leading-6 text-warn-ink">
                      الفترة دي اتعملها مستخلص قبل الإشعار{(shareData.summary.changedAfterPayout.noteNumbers ?? []).length > 1 ? 'ات' : ''}
                      {' '}{(shareData.summary.changedAfterPayout.noteNumbers ?? []).join(' · ')}، والرقم فوق اتغير بعدها بمبلغ{' '}
                      <b className="font-mono">{fmtEGP(shareData.summary.changedAfterPayout.shareMinor)}</b>.
                      المستخلص المصروف ثابت كما هو — هذا بيان الفترة الحالي، ويُسوَّى الفرق مع الطبيب.
                    </div>
                  )}

                  {/* pharmacy is out of the base by design, and the screen says so
                      rather than leaving it to be discovered from a missing row */}
                  <div className="mt-1 text-[11px] text-soft">
                    الصيدلية ليست جزءاً من أساس الطبيب — الدواء ليس إيراد الطبيب، وإن نص التعاقد على غير ذلك، وجب تسجيلها كنسبة على فئة مستقلة.
                  </div>
                </div>
              )}
              <div className="mt-2 flex items-center gap-2 text-xs">
                <span className="text-soft">الفترة:</span>
                {/* «من … إلى …» rather than an arrow: in a right-to-left line the arrow
                    points at the start date, so the period reads backwards, and a reader
                    checking a payout should not have to work out which end is which */}
                <span className="font-mono">من <DateText value={shareData.summary.from} /> إلى <DateText value={lastIncluded(shareData.summary.to)} /></span>
                <Button size="sm" variant="outline" onClick={() => loadShareMonth(0)}>الشهر الحالي</Button>
                <Button size="sm" variant="outline" onClick={() => loadShareMonth(-1)}>الشهر الماضي</Button>
              </div>
              <div className="mt-3 flex justify-end">
                <Button size="sm" onClick={raisePayout}>اعمل مستخلص الشهر</Button>
              </div>
              <div className="mt-4">
                <div className="mb-1 text-xs font-bold text-soft">المستخلصات</div>
                {!(shareData.payouts ?? []).length && <div className="text-xs text-soft">لا توجد مستخلصات بعد</div>}
                {(shareData.payouts ?? []).map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between border-b border-line py-1.5 text-xs last:border-0">
                    <span className="font-mono">من <DateText value={p.periodStart} /> إلى <DateText value={lastIncluded(p.periodEnd)} /></span>
                    <span className="font-mono font-bold">{fmtEGP(p.totalMinor)}</span>
                    <span className={p.status === 'paid' ? 'text-soft' : 'text-warn-ink'}>{p.status === 'paid' ? 'مصروف' : 'غير مصروف'}</span>
                    {p.status !== 'paid' && <Button size="sm" variant="outline" onClick={() => payOut(p.id)}>تم الصرف</Button>}
                  </div>
                ))}
              </div>
            </>
          )}
        </Modal>
      )}

      {delId && (
        <Modal title="حذف الطبيب" onClose={() => setDelId(null)} width={400}>
          <p className="text-sm leading-6">
            هتحذف <b>{delId?.name}</b> — {delId?.specialty ? `${delId.specialty}، ` : ''}مواعيده هتتشال معاه.
          </p>
          <p className="mt-2 text-sm leading-6 text-soft">
            لا تُحذف مواعيده المحجوزة، لكنها لا تظهر في جدول اليوم. وإن أردت توقفه فترة، «إجازة» أنسب من الحذف.
          </p>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button onClick={() => setDelId(null)}>سيب الطبيب زي ما هو</Button>
            <Button variant="outline" onClick={async () => {
              try { await api(`/api/doctors/${delId.id}`, { method: 'DELETE' }); toast('تم الحذف'); setDelId(null); load(); }
              catch (e: any) { toast(e.message, 'err'); }
            }}>أيوه، احذف الطبيب</Button>
          </div>
        </Modal>
      )}
    </>
  );
}

/**
 * The last day a period includes.
 *
 * Payout periods are half-open [start, end): a payout ending 06/12 and one starting 06/12
 * are adjacent, not overlapping, which is what the overlap guard relies on. Printing that
 * exclusive bound as «إلى 01/01/2027» on a December statement makes a reader work out
 * whether New Year's Day is inside December, so the screen shows the last included day and
 * the arithmetic keeps the exclusive one. Do not "fix" this by adding a day to the query.
 */
function lastIncluded(iso: string): Date {
  const d = new Date(iso);
  d.setDate(d.getDate() - 1);
  return d;
}

/** "09:30" → 570 */
function toMin(label: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(label.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** 570 → "09:30" */
function fromMin(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}
