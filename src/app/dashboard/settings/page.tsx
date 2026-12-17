'use client';
import { useCallback, useEffect, useState } from 'react';
import { Phone } from '@/components/Phone';
import { api } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { fmtDate, fmtDateTime } from '@/lib/dates';
import { isEgyptianMobile } from '@/lib/phone';
import { ARABIC_WEEK, WorkingHoursEditor, HourRange } from '@/components/WorkingHoursEditor';
import { Ident } from '@/components/ui/Ident';
import { DateText } from '@/components/Unit';

const roleLabel: Record<string, string> = { OWNER: 'المالك', DOCTOR: 'طبيب', ASSISTANT: 'مساعد' };

export default function SettingsPage() {
  const [data, setData] = useState<any>(null);
  const [waStatus, setWaStatus] = useState<any>(null);
  const [tab, setTab] = useState<'BAILEYS' | 'META'>('BAILEYS');
  const [linkPhone, setLinkPhone] = useState('');
  const [metaId, setMetaId] = useState('');
  const [testMsg, setTestMsg] = useState('');
  const [outbox, setOutbox] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [clinicForm, setClinicForm] = useState<any>(null);
  const [memberForm, setMemberForm] = useState<any>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const [clinicHours, setClinicHours] = useState<any>(null);
  const [hoursForm, setHoursForm] = useState<{ timezone: string; ranges: HourRange[] } | null>(null);
  const { toast } = useToast();

  const loadWa = useCallback(async () => {
    const d = await api<any>('/api/admin/whatsapp/status');
    setWaStatus(d);
    setOutbox(d.outbox ?? []);
    setMetaId(current => current || d.phoneNumberId || '');
    if (d.provider === 'META') setTab('META');
  }, []);

  const load = useCallback(() => {
    api('/api/settings').then(setData).catch(e => toast(e.message, 'err'));
    loadWa().catch(() => {});
    api('/api/clinic-hours').then(setClinicHours).catch(() => {});
  }, [toast, loadWa]);
  useEffect(load, [load]);

  // while a number is pairing, the code (or the connection) arrives a moment
  // later from WhatsApp, so the screen follows it instead of guessing
  useEffect(() => {
    if (waStatus?.status !== 'PAIRING') return;
    const timer = setInterval(() => { loadWa().catch(() => {}); }, 2500);
    return () => clearInterval(timer);
  }, [waStatus?.status, loadWa]);

  const startLink = async () => {
    setBusy(true);
    try {
      await api('/api/admin/whatsapp/link', { method: 'POST', body: { phone: linkPhone } });
      await loadWa();
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };
  const unlink = async () => {
    setBusy(true);
    try {
      await api('/api/admin/whatsapp/disconnect', { method: 'POST' });
      await loadWa();
      toast('تم فصل الرقم');
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };
  const testSend = async () => {
    setBusy(true);
    try {
      await api('/api/admin/whatsapp/test', { method: 'POST', body: {} });
      setTestMsg('تم إرسال رسالة تجريبية ✓');
      await loadWa();
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };
  const saveMeta = async () => {
    setBusy(true);
    try {
      await api('/api/admin/whatsapp/provider', { method: 'PATCH', body: { provider: 'META', phoneNumberId: metaId } });
      await loadWa();
      toast('تم حفظ إعدادات Meta ✓');
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };
  const useDryRun = async () => {
    setBusy(true);
    try {
      await api('/api/admin/whatsapp/provider', { method: 'PATCH', body: { provider: 'NONE' } });
      await loadWa();
      toast('الرسائل هتتسجل من غير إرسال');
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


  if (!data) return <div className="text-sm text-soft">جاري التحميل...</div>;
  const c = data.clinic;
  const isOwner = data.me.role === 'OWNER';

  return (
    <>
      <h1 className="mb-6 text-xl font-extrabold">الإعدادات</h1>
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Clinic info */}
        <div className="card">
          <div className="card-head"><h3 className="font-bold">بيانات العيادة</h3>
            {isOwner && <Button size="sm" variant="outline" onClick={() => setClinicForm({ name: c.name, specialty: c.specialty ?? '', phone: c.phone ?? '', address: c.address ?? '', taxRegistrationNumber: c.taxRegistrationNumber ?? '' })}>تعديل</Button>}</div>
          <div className="card-body text-sm">
            <div className="flex justify-between border-b border-line py-2"><span className="text-soft">الاسم</span><b>{c.name}</b></div>
            <div className="flex justify-between border-b border-line py-2"><span className="text-soft">التخصص</span><span>{c.specialty || '—'}</span></div>
            <div className="flex justify-between border-b border-line py-2"><span className="text-soft">الهاتف</span><Ident className="font-mono text-xs">{c.phone || '—'}</Ident></div>
            <div className="flex justify-between border-b border-line py-2"><span className="text-soft">العنوان</span><span>{c.address || '—'}</span></div>
            <div className="flex justify-between py-2"><span className="text-soft">الرقم الضريبي</span><Ident className="font-mono text-xs">{c.taxRegistrationNumber || '—'}</Ident></div>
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
            <div className="flex justify-between border-b border-line py-2">
              <span className="text-soft">المنطقة الزمنية</span>
              <span className="font-mono text-xs">{clinicHours?.timezone ?? '—'}</span>
            </div>
            {ARABIC_WEEK.map(day => {
              const own = (clinicHours?.hours ?? []).filter((h: any) => h.weekday === day.weekday);
              return (
                <div key={day.weekday} className="flex justify-between border-b border-line py-2 last:border-0">
                  <span className="text-soft">{day.label}</span>
                  <span className="font-mono text-xs">
                    {own.length
                      ? own.map((h: any) => `${pad(h.startMinute)}-${pad(h.endMinute)}`).join(' / ')
                      : 'مغلق'}
                  </span>
                </div>
              );
            })}
            <p className="mt-2 text-[11px] text-soft">تُستخدم هذه المواعيد لأي طبيب لم يحدد مواعيده الخاصة.</p>
            {clinicHours && (clinicHours.hours ?? []).length === 0 && (
              <p className="mt-2 rounded-lg bg-warn-fill px-3 py-2 text-[11px] text-warn-ink">
                لم تُضبط مواعيد العيادة بعد — لن يظهر أي ميعاد للحجز حتى تضيف فترات العمل.
              </p>
            )}
          </div>
        </div>

        {/* WhatsApp */}
        <div className="card lg:col-span-2">
          <div className="card-head">
            <h3 className="font-bold">واتساب التنبيهات</h3>
            <Badge tone={waStatus?.connected ? 'green' : waStatus?.status === 'PAIRING' ? 'amber' : 'gray'}>
              {waStatus?.connected
                ? `متصل: ${waStatus.phone ?? ''}`
                : waStatus?.status === 'PAIRING' ? 'جاري الربط' : 'غير متصل'}
            </Badge>
          </div>
          <div className="card-body space-y-3">
            <p className="text-[11px] text-soft">
              اربط رقم واتساب العيادة ليتم إرسال تأكيدات الحجز وتنبيهات الطابور وروابط التقييم وتذكير الموعد تلقائياً للمرضى.
            </p>

            {isOwner && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setTab('BAILEYS')}
                  className={tab === 'BAILEYS' ? 'border-primary-600 bg-primary-50 text-primary-700' : ''}>
                  رقم العيادة (ربط مباشر)
                </Button>
                <Button size="sm" variant="outline" onClick={() => setTab('META')}
                  className={tab === 'META' ? 'border-primary-600 bg-primary-50 text-primary-700' : ''}>
                  Meta Cloud API
                </Button>
                {waStatus?.provider !== 'NONE' && (
                  <Button size="sm" variant="outline" disabled={busy} onClick={useDryRun}>
                    تسجيل بدون إرسال
                  </Button>
                )}
              </div>
            )}

            {tab === 'BAILEYS' && (
              <div className="space-y-2 rounded-xl border border-line p-3">
                {waStatus?.connected && waStatus?.provider === 'BAILEYS' ? (
                  <>
                    <div className="text-sm">
                      الرقم المتصل: <b><Phone value={waStatus.phone} /></b>
                    </div>
                    <Button size="sm" variant="outline" className="w-full" disabled={busy} onClick={testSend}>
                      إرسال رسالة تجريبية
                    </Button>
                    {testMsg && <p className="rounded-lg bg-ok-fill px-3 py-2 text-[11px] text-ok-ink">{testMsg}</p>}
                    {isOwner && (
                      <Button size="sm" variant="danger" className="w-full" disabled={busy} onClick={unlink}>
                        فصل الربط
                      </Button>
                    )}
                  </>
                ) : waStatus?.status === 'PAIRING' ? (
                  <>
                    {waStatus.pairingCode ? (
                      <>
                        <label className="field-label">كود الاقتران من واتساب</label>
                        <div className="rounded-xl bg-inverse px-4 py-3 text-center text-2xl font-extrabold tracking-[0.35em] text-primary-ink" dir="ltr">
                          {waStatus.pairingCode}
                        </div>
                        <p className="text-[11px] leading-5 text-soft">
                          على الموبايل اللي فيه رقم العيادة: واتساب ← الإعدادات ← الأجهزة المرتبطة ← ربط جهاز ← الربط برقم الهاتف، واكتب الكود ده.
                        </p>
                      </>
                    ) : waStatus.qr ? (
                      <>
                        <label className="field-label">امسح الكود من واتساب</label>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={waStatus.qr} alt="كود ربط واتساب" className="mx-auto h-[260px] w-[260px]" />
                        <p className="text-[11px] text-soft">واتساب ← الإعدادات ← الأجهزة المرتبطة ← ربط جهاز.</p>
                      </>
                    ) : (
                      <p className="text-[11px] text-soft">جاري طلب الكود من واتساب...</p>
                    )}
                    {waStatus.error && (
                      <p className="rounded-lg bg-warn-fill px-3 py-2 text-[11px] text-warn-ink">{waStatus.error}</p>
                    )}
                    {isOwner && (
                      <Button size="sm" variant="outline" className="w-full" disabled={busy} onClick={unlink}>
                        إلغاء
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    <label className="field-label">رقم واتساب العيادة</label>
                    <input className="inp" dir="ltr" placeholder="01xxxxxxxxx" value={linkPhone}
                      onChange={e => setLinkPhone(e.target.value)} />
                    {linkPhone && !isEgyptianMobile(linkPhone) && (
                      <p className="text-[11px] text-bad-ink">رقم موبايل مصري مش صحيح — اكتبه بالشكل 01xxxxxxxxx</p>
                    )}
                    {isOwner && (
                      <Button size="sm" className="w-full" disabled={!isEgyptianMobile(linkPhone) || busy} onClick={startLink}>
                        ربط الرقم
                      </Button>
                    )}
                    {waStatus?.status === 'RECONNECTING' && (
                      <p className="rounded-lg bg-warn-fill px-3 py-2 text-[11px] text-warn-ink">جاري إعادة الاتصال بواتساب...</p>
                    )}
                    {(waStatus?.status === 'LOGGED_OUT' || waStatus?.status === 'FAILED') && waStatus.error && (
                      <p className="rounded-lg bg-bad-fill px-3 py-2 text-[11px] text-bad-ink">{waStatus.error}</p>
                    )}
                    <p className="rounded-lg bg-canvas px-3 py-2 text-[11px] leading-5 text-soft">
                      الربط بيدخل رقم العيادة كجهاز مرتبط على واتساب نفسه. المكتبة اللي بتعمل ده غير رسمية، وواتساب ممكن يحظر
                      الرقم لو الرسايل كتير أو حد عمل report — استخدم رقم العيادة وخلي العدد معقول في اليوم.
                    </p>
                  </>
                )}
              </div>
            )}

            {tab === 'META' && (
              <div className="space-y-2 rounded-xl border border-line p-3">
                <label className="field-label">رقم الواتساب لدى Meta (Phone number ID)</label>
                <input className="inp" dir="ltr" placeholder="PNID-..." value={metaId}
                  onChange={e => setMetaId(e.target.value)} />
                {isOwner && (
                  <Button size="sm" className="w-full" disabled={!metaId || busy} onClick={saveMeta}>
                    حفظ إعدادات Meta
                  </Button>
                )}
                <p className="text-[11px] leading-5 text-soft">
                  محتاج <span dir="ltr">WA_META_TOKEN</span> على السيرفر، وتمبلتس معتمدة للمرسل اللي برّه نافذة الـ24 ساعة.
                  {waStatus && !waStatus.metaConfigured && ' التوكن مش مضبوط على السيرفر، فأي إرسال هيفشل ورسالته هتوضّح السبب.'}
                </p>
              </div>
            )}

            {waStatus?.demoMode && (
              <p className="rounded-lg bg-warn-fill px-3 py-2 text-[11px] text-warn-ink">
                وضع تجريبي: مفيش مزود واتساب مختار، فالرسايل بتتسجل في صندوق الصادر ومش بتوصل للمرضى.
              </p>
            )}

            <div className="mt-3 space-y-1 border-t border-line pt-3 text-[11px] text-soft">
              <div className="pt-1 font-bold text-soft">رسائل واردة من المرضى</div>
              {!waStatus?.inbound?.length ? (
                <div>لا رسائل واردة بعد</div>
              ) : waStatus.inbound.map((m: any) => (
                <div key={m.id} className="rounded-lg bg-canvas px-3 py-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-ink">{m.patient ?? m.fromPhone}</span>
                    <span dir="ltr" className="text-soft"><DateText value={m.receivedAt} time /></span>
                  </div>
                  <div className="text-soft">{m.body}</div>
                </div>
              ))}
            </div>
            {outbox.length > 0 && (
              <div className="mt-2">
                <div className="mb-1 text-xs font-bold">آخر الرسائل</div>
                {outbox.slice(0, 5).map((m: any) => (
                  <div key={m.id} className="border-b border-line py-1.5 text-[11px] last:border-0">
                    <Phone className="font-mono" value={m.toPhone} />
                    <Badge tone={m.status === 'SENT' ? 'green' : m.status === 'FAILED' ? 'red' : 'gray'}>
                      {m.status === 'SENT' ? 'أُرسلت' : m.status === 'FAILED' ? 'فشلت' : 'مسجلة'}
                    </Badge>
                    {/* the whole message, breaks kept: a cut date is worse than a long line */}
                    <div className="whitespace-pre-line text-soft">{m.body}</div>
                    {m.error && <div className="text-bad-ink">{m.error}</div>}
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
              <div key={u.id} className="flex items-center justify-between border-b border-line px-5 py-3 last:border-0">
                <div>
                  <div className="text-sm font-semibold">{u.name} {u.id === data.me.userId && <span className="text-xs text-soft">(أنت)</span>}</div>
                  <div className="font-mono text-xs text-soft">{u.email}</div>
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
            {/* optional on purpose: printing it matters for the clinic's records, but a
                missing number must never stop an invoice from being issued */}
            <div className="col-span-2"><label className="field-label">الرقم الضريبي (اختياري)</label>
              <input className="inp" dir="ltr" value={clinicForm.taxRegistrationNumber ?? ''}
                onChange={e => setClinicForm({ ...clinicForm, taxRegistrationNumber: e.target.value })} />
              <p className="mt-1 text-[11px] text-soft">بيظهر على كل فاتورة وإشعار دائن مطبوع. لو فاضي، المستندات بتطبع من غيره.</p>
            </div>
            {/* the term decides when an invoice falls due, so «فات ميعادها» is a
                fact the system can state rather than a guess */}
            <div className="col-span-2"><label className="field-label">مدة السداد (بالأيام)</label>
              <input className="inp" inputMode="numeric" dir="ltr" value={clinicForm.paymentTermDays ?? 0}
                onChange={e => setClinicForm({ ...clinicForm, paymentTermDays: e.target.value })} />
              <p className="mt-1 text-[11px] text-soft">0 يعني الفاتورة مستحقة في نفس يوم إصدارها — ومتتأخرش غير بعد نهاية اليوم.</p>
            </div>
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
            <div className="mt-1 text-[11px] text-soft">مثال: Africa/Cairo — تُخزَّن المواعيد بتوقيت UTC وتُعرض بتوقيت العيادة.</div>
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
          <p className="mb-1 text-xs text-soft">ينشأ حساب دخول جديد داخل عيادتك بصلاحيات محددة.</p>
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
          <p className="text-sm text-soft">سيتم حذف حساب العضو من عيادتك. متأكد؟</p>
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
