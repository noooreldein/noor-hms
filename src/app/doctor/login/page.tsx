'use client';
/** The referring doctor's door. */
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function DoctorLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    const res = await fetch('/api/doctor/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
    });
    setBusy(false);
    if (!res.ok) { setErr((await res.json().catch(() => ({}))).error ?? 'تعذر تسجيل الدخول'); return; }
    router.push('/doctor');
  };
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-sm flex-col justify-center gap-3 p-6">
      <div>
        <h1 className="text-lg font-extrabold text-ink">دخول الأطباء</h1>
        <p className="text-xs text-soft">ترى الطلبات التي أرسلتها، والتقارير التي اتعتمدت وخرجت.</p>
      </div>
      <form onSubmit={submit} className="space-y-2">
        <input value={email} onChange={e => setEmail(e.target.value)} placeholder="البريد" dir="ltr" className="w-full rounded-xl border border-line px-3 py-2 text-sm text-ink" />
        <input value={password} onChange={e => setPassword(e.target.value)} type="password" placeholder="كلمة المرور" dir="ltr" className="w-full rounded-xl border border-line px-3 py-2 text-sm text-ink" />
        {err && <div className="text-xs font-bold text-red-700">{err}</div>}
        <button disabled={busy} className="w-full rounded-xl bg-primary-600 px-4 py-2 text-sm font-extrabold text-primary-ink disabled:opacity-50">دخول</button>
      </form>
    </div>
  );
}
