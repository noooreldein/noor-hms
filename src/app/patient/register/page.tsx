'use client';
import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';
import { DateField } from '@/components/ui/DateField';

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
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-900 via-slate-900 to-slate-800 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl">
        <div className="mb-1 flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-xl font-extrabold text-white">N</div>
          <div>
            <div className="text-base font-bold">حساب مريض جديد</div>
            <div className="text-[11px] text-slate-500">احجز دكتوردك وشوف روشتاتك أونلاين</div>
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
              <option value="">—</option><option value="ذكر">ذكر</option><option value="أنثى">أنثى</option>
            </select></div>
          <div><label className="field-label">تاريخ الميلاد</label>
            <DateField value={form.birthDate} onChange={iso => set('birthDate', iso)} /></div>
          <div className="col-span-2"><label className="field-label">كلمة المرور * (8 أحرف ورقم)</label>
            <input className="inp" type="password" required value={form.password} onChange={e => set('password', e.target.value)} /></div>
          {err && <div className="col-span-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{err}</div>}
          <button className="btn-primary col-span-2 mt-2 w-full !bg-emerald-600 hover:!bg-emerald-700" disabled={busy}>
            {busy ? 'جاري الإنشاء...' : 'إنشاء الحساب'}
          </button>
        </form>
        <p className="mt-5 text-center text-xs text-slate-500">
          لديك حساب؟ <Link href="/patient/login" className="font-bold text-emerald-600">سجل الدخول</Link>
        </p>
      </div>
    </main>
  );
}
