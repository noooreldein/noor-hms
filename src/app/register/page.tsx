'use client';
import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';

export default function RegisterPage() {
  const [form, setForm] = useState({ name: '', email: '', password: '', clinicName: '', specialty: '', phone: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      await api('/api/auth/register', { method: 'POST', body: form });
      location.href = '/dashboard';
    } catch (e: any) {
      setErr(e.message);
    } finally { setBusy(false); }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-primary-900 via-slate-900 to-slate-800 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-8 shadow-2xl">
        <div className="mb-1 flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-600 text-xl font-extrabold text-white">M</div>
          <div>
            <div className="text-base font-bold">أنشئ حساب عيادتك</div>
            <div className="text-[11px] text-slate-500">نسخة كاملة لعيادتك — بياناتك على السيرفر بتاعك</div>
          </div>
        </div>
        <form onSubmit={submit} className="mt-4 grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="field-label">اسم العيادة *</label>
            <input className="inp" required value={form.clinicName} onChange={e => set('clinicName', e.target.value)} />
          </div>
          <div>
            <label className="field-label">التخصص</label>
            <input className="inp" placeholder="أسنان، عظام..." value={form.specialty} onChange={e => set('specialty', e.target.value)} />
          </div>
          <div>
            <label className="field-label">هاتف العيادة</label>
            <input className="inp" dir="ltr" value={form.phone} onChange={e => set('phone', e.target.value)} />
          </div>
          <div>
            <label className="field-label">اسمك *</label>
            <input className="inp" required value={form.name} onChange={e => set('name', e.target.value)} />
          </div>
          <div>
            <label className="field-label">البريد الإلكتروني *</label>
            <input className="inp" dir="ltr" type="email" required value={form.email} onChange={e => set('email', e.target.value)} />
          </div>
          <div className="col-span-2">
            <label className="field-label">كلمة المرور * (8 أحرف ورقم على الأقل)</label>
            <input className="inp" type="password" required value={form.password} onChange={e => set('password', e.target.value)} />
          </div>
          {err && <div className="col-span-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{err}</div>}
          <button className="btn-primary col-span-2 mt-2 w-full" disabled={busy}>
            {busy ? 'جاري إنشاء الحساب...' : 'إنشاء العيادة والبدء'}
          </button>
        </form>
        <p className="mt-5 text-center text-xs text-slate-500">
          لديك حساب؟ <Link href="/login" className="font-bold text-primary-600">سجل الدخول</Link>
        </p>
      </div>
    </main>
  );
}
