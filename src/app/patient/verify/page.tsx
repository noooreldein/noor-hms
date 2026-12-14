'use client';
import { useEffect, useState } from 'react';
import { Ico } from '@/components/ui/Icon';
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
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-ok via-inverse to-inverse p-4">
      <div className="w-full max-w-sm rounded-2xl bg-surface p-8 text-center shadow-2xl">
        {state === 'working' && <p className="text-sm text-soft">جاري تأكيد البريد...</p>}
        {state === 'done' && (
          <>
            <div className="flex justify-center text-ok-ink"><Ico name="check" className="h-12 w-12" /></div>
            <h1 className="mt-3 text-lg font-extrabold">تم تأكيد بريدك</h1>
            <p className="mt-1 text-sm text-soft">
              حسابك دلوقتي مؤكد — تقدر تربطه بملفك الطبي في العيادة لما تحجز.
            </p>
            <Link href="/patient" className="btn-primary mt-5 inline-block w-full">الدخول للبوابة</Link>
          </>
        )}
        {state === 'error' && (
          <>
            <div className="flex justify-center text-warn-ink"><Ico name="warning" className="h-12 w-12" /></div>
            <h1 className="mt-3 text-lg font-extrabold">التأكيد لم يكتمل</h1>
            <p className="mt-1 text-sm text-soft">{message}</p>
            <Link href="/patient" className="btn-outline mt-5 inline-block w-full">رجوع للبوابة</Link>
          </>
        )}
        <p className="mt-6 text-[10px] text-soft">مدار HMS — نظام إدارة العيادات</p>
      </div>
    </main>
  );
}
