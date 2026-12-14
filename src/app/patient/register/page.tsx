'use client';
import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';
import { DateField } from '@/components/ui/DateField';
import { GENDER_OPTIONS } from '@/lib/gender';

export default function PatientRegisterPage() {
  const [form, setForm] = useState({ name: '', email: '', password: '', phone: '', gender: '', birthDate: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      await api('/api/patient/auth/register', { method: 'POST', body: form });
      location.href = '/patient';
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-ok via-inverse to-inverse p-4">
      <div className="w-full max-w-md rounded-2xl bg-surface p-8 shadow-2xl">
        <div className="mb-1 flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-xl font-extrabold text-primary-ink">M</div>
          <div>
            <div className="text-base font-bold">حساب مريض جديد</div>
            <div className="text-[11px] text-soft">احجز دكتوردك وشوف روشتاتك أونلاين</div>
          </div>
        </div>
        <form onSubmit={submit} className="mt-4 grid grid-cols-2 gap-3">
          <div className="col-span-2"><label className="field-label">الاسم *</label>
            <input className="inp" required value={form.name} onChange={e => set('name', e.target.value)} /></div>
          <div><label className="field-label">البريد *</label>
            <input className="inp" dir="ltr" type="email" required value={form.email} onChange={e => set('email', e.target.value)} /></div>
          <div><label className="field-label">الهاتف *</label>
            <input className="inp" dir="ltr" placeholder="01xxxxxxxxx" required value={form.phone} onChange={e => set('phone', e.target.value)} /></div>
          <div><label className="field-label">النوع</label>
            <select className="inp" value={form.gender} onChange={e => set('gender', e.target.value)}>
              <option value="">—</option>
              {GENDER_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select></div>
          <div><label className="field-label">تاريخ الميلاد</label>
            <DateField value={form.birthDate} onChange={iso => set('birthDate', iso)} /></div>
          <div className="col-span-2"><label className="field-label">كلمة المرور * (8 أحرف ورقم)</label>
            <input className="inp" type="password" required value={form.password} onChange={e => set('password', e.target.value)} /></div>
          {err && <div className="col-span-2 rounded-lg bg-bad-fill px-3 py-2 text-xs text-bad-ink">{err}</div>}
          <button className="btn-primary col-span-2 mt-2 w-full !bg-primary hover:!bg-primary" disabled={busy}>
            {busy ? 'جاري الإنشاء...' : 'إنشاء الحساب'}
          </button>
        </form>
        <p className="mt-5 text-center text-xs text-soft">
          لديك حساب؟ <Link href="/patient/login" className="font-bold text-primary-text">سجل الدخول</Link>
        </p>
      </div>
    </main>
  );
}
