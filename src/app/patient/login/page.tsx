'use client';
import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';

export default function PatientLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      await api('/api/patient/auth/login', { method: 'POST', body: { email, password } });
      location.href = '/patient';
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-900 via-slate-900 to-slate-800 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl">
        <div className="mb-1 flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-xl font-extrabold text-white">M</div>
          <div>
            <div className="text-base font-bold">بوابة المريض</div>
            <div className="text-[11px] text-slate-500">مدار HMS</div>
          </div>
        </div>
        <p className="mb-6 text-sm text-slate-500">سجل دخول لمتابعة مواعيدك وروشتاتك</p>
        <form onSubmit={submit}>
          <label className="field-label">البريد الإلكتروني</label>
          <input className="inp" type="email" dir="ltr" value={email} required onChange={e => setEmail(e.target.value)} />
          <label className="field-label">كلمة المرور</label>
          <input className="inp" type="password" value={password} required onChange={e => setPassword(e.target.value)} />
          {err && <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{err}</div>}
          <button className="btn-primary mt-5 w-full !bg-emerald-600 hover:!bg-emerald-700" disabled={busy}>
            {busy ? 'جاري الدخول...' : 'دخول'}
          </button>
        </form>
        <p className="mt-5 text-center text-xs text-slate-500">
          جديد هنا؟ <Link href="/patient/register" className="font-bold text-emerald-600">أنشئ حساب مريض</Link>
          {' · '}<Link href="/login" className="text-slate-400">دخول العيادات</Link>
        </p>
      </div>
    </main>
  );
}
