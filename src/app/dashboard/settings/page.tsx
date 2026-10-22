'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { PLANS, planOf } from '@/lib/plans';
import { fmtDate } from '@/lib/dates';

const roleLabel: Record<string, string> = { OWNER: 'المالك', DOCTOR: 'طبيب', ASSISTANT: 'مساعد' };

export default function SettingsPage() {
  const [data, setData] = useState<any>(null);
  const [billing, setBilling] = useState<any>(null);
  const [clinicForm, setClinicForm] = useState<any>(null);
  const [memberForm, setMemberForm] = useState<any>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const { toast } = useToast();

  const load = useCallback(() => {
    api('/api/settings').then(setData).catch(e => toast(e.message, 'err'));
    api('/api/billing').then(setBilling).catch(() => {});
  }, [toast]);
  useEffect(load, [load]);

  const saveClinic = async () => {
    try {
      await api('/api/settings', { method: 'PATCH', body: clinicForm });
      toast('تم حفظ بيانات العيادة ✓'); setClinicForm(null); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const addMember = async () => {
    try {
      await api('/api/team', { method: 'POST', body: memberForm });
      toast('تمت إضافة العضو ✓'); setMemberForm(null); load();
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const upgrade = async (plan: string) => {
    try {
      const res = await api<{ url?: string }>('/api/stripe/checkout', { method: 'POST', body: { plan } });
      if (res.url) location.href = res.url;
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

        {/* Subscription */}
        <div className="card">
          <div className="card-head"><h3 className="font-bold">الاشتراك والباقة</h3>
            <Badge tone={c.subscriptionStatus === 'ACTIVE' ? 'green' : c.subscriptionStatus === 'PAST_DUE' ? 'red' : 'amber'}>
              {({ TRIALING: 'تجربة', ACTIVE: 'مفعلة', PAST_DUE: 'دفعة متأخرة', CANCELED: 'ملغاة' } as any)[c.subscriptionStatus]}
            </Badge></div>
          <div className="card-body">
            <div className="mb-2 text-sm">الباقة الحالية: <b>{planOf(c.plan).name}</b>
              {c.trialEndsAt && <span className="text-xs text-slate-500"> · تنتهي التجربة {fmtDate(c.trialEndsAt)}</span>}</div>
            {billing && (
              <div className="rounded-lg bg-slate-50 p-3">
                {usageRow('الأطباء', billing.usage.doctors, billing.limits.doctors)}
                {usageRow('المرضى', billing.usage.patients, billing.limits.patients)}
                {usageRow('الروشتات', billing.usage.prescriptions, billing.limits.prescriptions)}
              </div>
            )}
            <div className="mt-3 grid grid-cols-3 gap-2">
              {PLANS.map(p => (
                <button key={p.key} disabled={!isOwner || p.key === c.plan}
                  onClick={() => upgrade(p.key)}
                  className={`rounded-lg border p-2 text-center text-xs transition ${p.key === c.plan ? 'border-brand-600 bg-brand-50 font-bold text-brand-700' : 'border-slate-200 hover:border-brand-600'}`}>
                  <div className="font-bold">{p.name}</div>
                  <div className="text-[10px] text-slate-500">{p.key === c.plan ? 'الحالية' : 'ترقية'}</div>
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-slate-400">الترقية تتم عبر Stripe Checkout — تفعّل بعد إضافة مفاتيح الدفع.</p>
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
