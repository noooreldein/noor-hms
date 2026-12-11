'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';

/** Landing page for the link in the verification email. */
export default function VerifyEmailPage() {
  const [state, setState] = useState<'working' | 'done' | 'error'>('working');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('token') || '';
    if (!token) {
      setState('error');
      setMessage('رابط التأكيد غير مكتمل');
      return;
    }
    api('/api/patient/auth/verify', { method: 'POST', body: { token } })
      .then(() => setState('done'))
      .catch((e: any) => { setState('error'); setMessage(e.message); });
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-900 via-slate-900 to-slate-800 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 text-center shadow-2xl">
        {state === 'working' && <p className="text-sm text-slate-500">جاري تأكيد البريد...</p>}
        {state === 'done' && (
          <>
            <div className="text-5xl">✅</div>
            <h1 className="mt-3 text-lg font-extrabold">تم تأكيد بريدك</h1>
            <p className="mt-1 text-sm text-slate-500">
              حسابك دلوقتي مؤكد — تقدر تربطه بملفك الطبي في العيادة لما تحجز.
            </p>
            <Link href="/patient" className="btn-primary mt-5 inline-block w-full">الدخول للبوابة</Link>
          </>
        )}
        {state === 'error' && (
          <>
            <div className="text-5xl">⚠️</div>
            <h1 className="mt-3 text-lg font-extrabold">التأكيد لم يكتمل</h1>
            <p className="mt-1 text-sm text-slate-500">{message}</p>
            <Link href="/patient" className="btn-outline mt-5 inline-block w-full">رجوع للبوابة</Link>
          </>
        )}
        <p className="mt-6 text-[10px] text-slate-400">مدار HMS — نظام إدارة العيادات</p>
      </div>
    </main>
  );
}
