'use client';
import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      await api('/api/auth/login', { method: 'POST', body: { email, password } });
      location.href = '/dashboard';
    } catch (e: any) {
      setErr(e.message);
    } finally { setBusy(false); }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-primary-900 via-inverse to-inverse p-4">
      <div className="w-full max-w-sm rounded-2xl bg-surface p-8 shadow-2xl">
        <div className="mb-1 flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-600 text-xl font-extrabold text-primary-ink">M</div>
          <div className="text-base font-bold">مدار HMS</div>
        </div>
        <p className="mb-6 text-sm text-soft">سجل الدخول لإدارة عيادتك</p>
        <form onSubmit={submit}>
          <label className="field-label">البريد الإلكتروني</label>
          <input className="inp" type="email" dir="ltr" value={email} required onChange={e => setEmail(e.target.value)} />
          <label className="field-label">كلمة المرور</label>
          <input className="inp" type="password" value={password} required onChange={e => setPassword(e.target.value)} />
          {err && <div className="mt-3 rounded-lg bg-bad-fill px-3 py-2 text-xs text-bad-ink">{err}</div>}
          <button className="btn-primary mt-5 w-full" disabled={busy}>{busy ? 'جاري الدخول...' : 'دخول'}</button>
        </form>
        <p className="mt-5 text-center text-xs text-soft">
          <span className="mt-4 block rounded-lg bg-canvas px-3 py-2 text-[11px] leading-5 text-soft" dir="ltr">
            demo: hoda@nileclinic.eg / clinic-demo-2026
          </span>
          ليس لديك حساب؟ <Link href="/register" className="font-bold text-primary-600">أنشئ عيادتك الآن</Link>
        </p>
      </div>
    </main>
  );
}
