'use client';
import { FormEvent, useState } from 'react';
import { Ico } from '@/components/ui/Icon';
import { useParams } from 'next/navigation';
import { api } from '@/lib/client';
import { Reveal } from '@/components/ui/Reveal';

/** Public one-time review page opened from the WhatsApp link. */
export default function PublicReviewPage() {
  const { token } = useParams();
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!stars) return setErr('اختار عدد النجوم');
    setErr(''); setBusy(true);
    try {
      await api('/api/public/review', { method: 'POST', body: { token, stars, comment } });
      setDone(true);
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-ok via-inverse to-inverse p-4">
      <Reveal className="w-full max-w-sm">
      <div className="w-full max-w-sm rounded-2xl bg-surface p-8 text-center shadow-2xl">
        {done ? (
          <>
            <div className="flex justify-center text-warn-ink"><Ico name="star" filled className="h-12 w-12" /></div>
            <h1 className="mt-3 text-lg font-extrabold">شكراً لتقييمك!</h1>
            <p className="mt-1 text-sm text-soft">تقييمك بيساعد مرضى كتير يختاروا صح.</p>
          </>
        ) : (
          <>
            <h1 className="text-lg font-extrabold">قيّم زيارتك</h1>
            <p className="mt-1 text-xs text-soft">رابط تقييم سري — لمرة واحدة بس</p>
            <form onSubmit={submit} className="mt-6">
              <div className="flex justify-center gap-1">
                {[1, 2, 3, 4, 5].map(i => (
                  <button key={i} type="button"
                    onClick={() => setStars(i)} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(0)}
                    className={`text-4xl transition ${(i <= (hover || stars)) ? 'scale-110 text-warn-ink' : 'text-inverse-muted'}`}>
                    <Ico name="star" filled={i <= (hover || stars)} className="h-9 w-9" />
                  </button>
                ))}
              </div>
              <textarea className="inp mt-4 min-h-20" placeholder="اكتب تجربتك (اختياري)"
                value={comment} onChange={e => setComment(e.target.value)} />
              {err && <p className="mt-2 text-xs text-bad-ink">{err}</p>}
              <button className="btn-primary mt-4 w-full !bg-ok hover:!bg-ok" disabled={busy}>
                {busy ? 'جاري الإرسال...' : 'إرسال التقييم'}
              </button>
            </form>
          </>
        )}
        <p className="mt-6 text-[10px] text-soft">مدار HMS — نظام إدارة العيادات</p>
      </div>
      </Reveal>
    </main>
  );
}
