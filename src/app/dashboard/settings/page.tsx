'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { fmtDate, fmtDateTime } from '@/lib/dates';
import { ARABIC_WEEK, WorkingHoursEditor, HourRange } from '@/components/WorkingHoursEditor';

const roleLabel: Record<string, string> = { OWNER: 'المالك', DOCTOR: 'طبيب', ASSISTANT: 'مساعد' };

export default function SettingsPage() {
  const [data, setData] = useState<any>(null);
  const [wa, setWa] = useState<any>({ connected: false, phone: '' });
  const [pairPhone, setPairPhone] = useState('');
  const [pairCode, setPairCode] = useState('');
  const [pairingSent, setPairingSent] = useState(false);
  const [demoCode, setDemoCode] = useState('');
  const [testMsg, setTestMsg] = useState('');
  const [outbox, setOutbox] = useState<any[]>([]);
  const [status, setStatus] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [billing, setBilling] = useState<any>(null);
  const [clinicForm, setClinicForm] = useState<any>(null);
  const [memberForm, setMemberForm] = useState<any>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const [clinicHours, setClinicHours] = useState<any>(null);
  const [hoursForm, setHoursForm] = useState<{ timezone: string; ranges: HourRange[] } | null>(null);
  const { toast } = useToast();

  const load = useCallback(() => {
    api('/api/settings').then((d: any) => { setData(d); setWa(d.clinic.whatsapp); }).catch(e => toast(e.message, 'err'));
    api('/api/admin/whatsapp/status').then((d: any) => { setOutbox(d.outbox); setStatus(d); }).catch(() => {});

    api('/api/billing').then(setBilling).catch(() => {});
    api('/api/clinic-hours').then(setClinicHours).catch(() => {});
  }, [toast]);
  useEffect(load, [load]);
  const requestCode = async () => {
    setBusy(true);
    try {
      const res = await api<{ demoCode?: string }>('/api/admin/whatsapp/request-code', { method: 'POST', body: { phone: pairPhone } });
      setPairingSent(true);
      setDemoCode(res.demoCode || '');
      toast('تم إرسال كود الاقتران ✓');
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };
  const verifyCode = async () => {
    setBusy(true);
    try {
      await api('/api/admin/whatsapp/verify', { method: 'POST', body: { code: pairCode } });
      const d = await api<any>('/api/settings');
      setWa(d.clinic.whatsapp); setPairingSent(false); setDemoCode('');
      toast('تم ربط الواتساب بنجاح ✓');
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };
  const disconnect = async () => {
    try {
      await api('/api/admin/whatsapp/disconnect', { method: 'POST' });
      setWa({ connected: false, phone: '' }); toast('تم فصل الرقم');
    } catch (e: any) { toast(e.message, 'err'); }
  };
  const testSend = async () => {
    setBusy(true);
    try {
      await api('/api/admin/whatsapp/test', { method: 'POST' });
      setTestMsg('تم إرسال رسالة تجريبية لرقم العيادة ✓');
      const d = await api<any>('/api/admin/whatsapp/status'); setOutbox(d.outbox); setStatus(d);
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };



  const saveClinic = async () => {
    try {
      await api('/api/settings', { method: 'PATCH', body: clinicForm });
      toast('تم حفظ بيانات العيادة ✓'); setClinicForm(null); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const saveClinicHours = async () => {
    if (!hoursForm) return;
    try {
      await api('/api/clinic-hours', { method: 'PUT', body: { timezone: hoursForm.timezone, ranges: hoursForm.ranges } });
      const fresh = await api<any>('/api/clinic-hours');
      setClinicHours(fresh); setHoursForm(null);
      toast('تم حفظ مواعيد العيادة ✓');
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const addMember = async () => {
    try {
      await api('/api/team', { method: 'POST', body: memberForm });
      toast('تمت إضافة العضو ✓'); setMemberForm(null); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };


  if (!data) return <div className="text-sm text-slate-500">جاري التحميل...</div>;
  const c = data.clinic;
  const isOwner = data.me.role === 'OWNER';

  const usageRow = (label: string, used: number, limit: number | null) => (
    <div className="flex items-center justify-between border-b border-slate-100 py-2.5 text-sm last:border-0">
      <span>{label}</span>
      <span className="font-mono text-xs">{used} / {limit ?? '∞'}</span>
    </div>
  );

  return (
    <>
      <h1 className="mb-6 text-xl font-extrabold">الإعدادات</h1>
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Clinic info */}
        <div className="card">
          <div className="card-head"><h3 className="font-bold">بيانات العيادة</h3>
            {isOwner && <Button size="sm" variant="outline" onClick={() => setClinicForm({ name: c.name, specialty: c.specialty ?? '', phone: c.phone ?? '', address: c.address ?? '' })}>تعديل</Button>}</div>
          <div className="card-body text-sm">
            <div className="flex justify-between border-b border-slate-100 py-2"><span className="text-slate-500">الاسم</span><b>{c.name}</b></div>
            <div className="flex justify-between border-b border-slate-100 py-2"><span className="text-slate-500">التخصص</span><span>{c.specialty || '—'}</span></div>
            <div className="flex justify-between border-b border-slate-100 py-2"><span className="text-slate-500">الهاتف</span><span className="font-mono text-xs">{c.phone || '—'}</span></div>
            <div className="flex justify-between py-2"><span className="text-slate-500">العنوان</span><span>{c.address || '—'}</span></div>
          </div>
        </div>

        {/* Clinic default working hours */}
        <div className="card">
          <div className="card-head"><h3 className="font-bold">مواعيد العيادة</h3>
            {isOwner && (
              <Button size="sm" variant="outline" onClick={() => setHoursForm({
                timezone: clinicHours?.timezone ?? 'Africa/Cairo',
                ranges: (clinicHours?.hours ?? []).map((h: any) => ({ weekday: h.weekday, startMinute: h.startMinute, endMinute: h.endMinute })),
              })}>تعديل</Button>
            )}</div>
          <div className="card-body text-sm">
            <div className="flex justify-between border-b border-slate-100 py-2">
              <span className="text-slate-500">المنطقة الزمنية</span>
              <span className="font-mono text-xs">{clinicHours?.timezone ?? '—'}</span>
            </div>
            {ARABIC_WEEK.map(day => {
              const own = (clinicHours?.hours ?? []).filter((h: any) => h.weekday === day.weekday);
              return (
                <div key={day.weekday} className="flex justify-between border-b border-slate-100 py-2 last:border-0">
                  <span className="text-slate-500">{day.label}</span>
                  <span className="font-mono text-xs">
                    {own.length
                      ? own.map((h: any) => `${pad(h.startMinute)}-${pad(h.endMinute)}`).join(' / ')
                      : 'مغلق'}
                  </span>
                </div>
              );
            })}
            <p className="mt-2 text-[11px] text-slate-500">تُستخدم هذه المواعيد لأي طبيب لم يحدد مواعيده الخاصة.</p>
            {clinicHours && (clinicHours.hours ?? []).length === 0 && (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-700">
                لم تُضبط مواعيد العيادة بعد — لن يظهر أي ميعاد للحجز حتى تضيف فترات العمل.
              </p>
            )}
          </div>
        </div>

        {/* WhatsApp */}
        <div className="card">
          <div className="card-head"><h3 className="font-bold">واتساب التنبيهات</h3>
            <Badge tone={wa.connected ? 'green' : 'slate'}>{wa.connected ? `متصل: ${wa.phone}` : 'غير متصل'}</Badge></div>
          <div className="card-body space-y-2">
            <p className="text-[11px] text-slate-500">اربط رقم واتساب العيادة ليتم إرسال تأكيدات الحجز وتنبيهات الطابور وروابط التقييم تلقائياً للمرضى.</p>
            {!wa.connected ? (
              <>
                {!pairingSent ? (
                  <>
                    <label className="field-label">رقم واتساب العيادة</label>
                    <input className="inp" dir="ltr" placeholder="01xxxxxxxxx" value={pairPhone}
                      onChange={e => setPairPhone(e.target.value)} />
                    {isOwner && <Button size="sm" className="w-full" disabled={!pairPhone || busy}
                      onClick={requestCode}>إرسال كود الاقتران</Button>}
                  </>
                ) : (
                  <>
                    <label className="field-label">كود الاقتران (اتبعث على الواتساب)</label>
                    <input className="inp text-center text-lg font-bold tracking-widest" dir="ltr" maxLength={6}
                      value={pairCode} onChange={e => setPairCode(e.target.value)} />
                    {demoCode && <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-700">وضع تجريبي (لا يوجد مزود واتساب مضبوط) — الكود: <b dir="ltr">{demoCode}</b></p>}
                    <div className="flex gap-2">
                      <Button size="sm" className="flex-1" disabled={pairCode.length !== 6 || busy} onClick={verifyCode}>تأكيد الاتصال</Button>
                      <Button size="sm" variant="outline" onClick={() => { setPairingSent(false); setDemoCode(''); }}>رقم آخر</Button>
                    </div>
                  </>
                )}
              </>
            ) : (
              <div className="space-y-2">
                <Button size="sm" variant="outline" className="w-full" disabled={busy} onClick={testSend}>إرسال رسالة تجريبية</Button>
                {testMsg && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-[11px] text-emerald-700">{testMsg}</p>}
                {isOwner && <Button size="sm" variant="danger" className="w-full" onClick={disconnect}>فصل الرقم</Button>}
              </div>
            )}

            <div className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
              <div>
                رقم الواتساب لدى Meta: <b dir="ltr">{status?.phoneNumberId ?? 'غير مضبوط'}</b>
              </div>
              {status?.demoMode && (
                <div className="rounded-lg bg-amber-50 px-3 py-2 text-amber-700">
                  وضع تجريبي: مفيش مزود واتساب مضبوط على السيرفر، فالرسايل بتتسجل في السجل ومش بتوصل للمرضى.
                </div>
              )}
              <div className="pt-1 font-bold text-slate-600">رسائل واردة من المرضى</div>
              {!status?.inbound?.length ? (
                <div>لا رسائل واردة بعد</div>
              ) : status.inbound.map((m: any) => (
                <div key={m.id} className="rounded-lg bg-slate-50 px-3 py-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">{m.patient ?? m.fromPhone}</span>
                    <span dir="ltr" className="text-slate-400">{fmtDateTime(m.receivedAt)}</span>
                  </div>
                  <div className="text-slate-600">{m.body}</div>
                </div>
              ))}
            </div>
            {outbox.length > 0 && (
              <div className="mt-2">
                <div className="mb-1 text-xs font-bold">آخر الرسائل</div>
                {outbox.slice(0, 5).map((m: any) => (
                  <div key={m.id} className="border-b border-slate-100 py-1.5 text-[11px] last:border-0">
                    <span className="font-mono" dir="ltr">{m.toPhone}</span>
                    <Badge tone={m.status === 'SENT' ? 'green' : 'slate'}>{m.status === 'SENT' ? 'أُرسلت' : 'مسجلة'}</Badge>
                    <div className="text-slate-500">{m.body.slice(0, 60)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Team */}
        <div className="card lg:col-span-2">
          <div className="card-head"><h3 className="font-bold">فريق العمل</h3>
            {isOwner && <Button size="sm" variant="outline" onClick={() => setMemberForm({ name: '', email: '', password: '', role: 'ASSISTANT' })}>+ عضو</Button>}</div>
          <div className="card-body p-0">
            {data.team.map((u: any) => (
              <div key={u.id} className="flex items-center justify-between border-b border-slate-100 px-5 py-3 last:border-0">
                <div>
                  <div className="text-sm font-semibold">{u.name} {u.id === data.me.userId && <span className="text-xs text-slate-400">(أنت)</span>}</div>
                  <div className="font-mono text-xs text-slate-500">{u.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={u.role === 'OWNER' ? 'primary' : 'gray'}>{roleLabel[u.role]}</Badge>
                  {isOwner && u.role !== 'OWNER' && (
                    <Button size="sm" variant="danger" onClick={() => setDelId(u.id)}>إزالة</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {clinicForm && (
        <Modal title="تعديل بيانات العيادة" onClose={() => setClinicForm(null)}>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2"><label className="field-label">الاسم</label>
              <input className="inp" value={clinicForm.name} onChange={e => setClinicForm({ ...clinicForm, name: e.target.value })} /></div>
            <div><label className="field-label">التخصص</label>
              <input className="inp" value={clinicForm.specialty} onChange={e => setClinicForm({ ...clinicForm, specialty: e.target.value })} /></div>
            <div><label className="field-label">الهاتف</label>
              <input className="inp" dir="ltr" value={clinicForm.phone} onChange={e => setClinicForm({ ...clinicForm, phone: e.target.value })} /></div>
            <div className="col-span-2"><label className="field-label">العنوان</label>
              <input className="inp" value={clinicForm.address} onChange={e => setClinicForm({ ...clinicForm, address: e.target.value })} /></div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setClinicForm(null)}>إلغاء</Button>
            <Button onClick={saveClinic}>حفظ</Button>
          </div>
        </Modal>
      )}

      {hoursForm && (
        <Modal title="مواعيد العيادة الافتراضية" onClose={() => setHoursForm(null)} width={620}>
          <div className="mb-3">
            <label className="field-label">المنطقة الزمنية</label>
            <input className="inp" dir="ltr" value={hoursForm.timezone}
              onChange={e => setHoursForm({ ...hoursForm, timezone: e.target.value })} />
            <div className="mt-1 text-[11px] text-slate-500">مثال: Africa/Cairo — تُخزَّن المواعيد بتوقيت UTC وتُعرض بتوقيت العيادة.</div>
          </div>
          <WorkingHoursEditor ranges={hoursForm.ranges} onChange={ranges => setHoursForm({ ...hoursForm, ranges })} />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setHoursForm(null)}>إلغاء</Button>
            <Button onClick={saveClinicHours}>حفظ</Button>
          </div>
        </Modal>
      )}

      {memberForm && (
        <Modal title="إضافة عضو للفريق" onClose={() => setMemberForm(null)}>
          <p className="mb-1 text-xs text-slate-500">ينشأ حساب دخول جديد داخل عيادتك بصلاحيات محددة.</p>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="field-label">الاسم *</label>
              <input className="inp" value={memberForm.name} onChange={e => setMemberForm({ ...memberForm, name: e.target.value })} /></div>
            <div><label className="field-label">البريد *</label>
              <input className="inp" dir="ltr" type="email" value={memberForm.email} onChange={e => setMemberForm({ ...memberForm, email: e.target.value })} /></div>
            <div><label className="field-label">كلمة مرور مبدئية *</label>
              <input className="inp" value={memberForm.password} onChange={e => setMemberForm({ ...memberForm, password: e.target.value })} /></div>
            <div><label className="field-label">الدور</label>
              <select className="inp" value={memberForm.role} onChange={e => setMemberForm({ ...memberForm, role: e.target.value })}>
                <option value="DOCTOR">طبيب</option><option value="ASSISTANT">مساعد</option>
              </select></div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setMemberForm(null)}>إلغاء</Button>
            <Button onClick={addMember}>إضافة</Button>
          </div>
        </Modal>
      )}

      {delId && (
        <Modal title="إزالة العضو" onClose={() => setDelId(null)} width={400}>
          <p className="text-sm text-slate-600">سيتم حذف حساب العضو من عيادتك. متأكد؟</p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDelId(null)}>إلغاء</Button>
            <Button variant="danger" onClick={async () => {
              try { await api(`/api/team/${delId}`, { method: 'DELETE' }); toast('تمت الإزالة'); setDelId(null); load(); }
              catch (e: any) { toast(e.message, 'err'); }
            }}>تأكيد</Button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** 570 -> "09:30" */
function pad(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}
