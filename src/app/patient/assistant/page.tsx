'use client';
/**
 * The lab's front desk, on screen.
 *
 * It is not a clinician and must not look like one: no coat, no portrait, no doctor's name. It answers
 * questions about the patient's own record — where their request is, what they owe, what is next — and it
 * says what it will not do before anybody types anything, because a refusal that only appears after the
 * question reads as evasive and one that is there from the start reads as policy.
 *
 * The label under each answer says how it was produced. With no model configured — the state this ships
 * in — everything is answered by a fixed rule, and the screen says so instead of implying a machine
 * understood the question.
 */
import { useState } from 'react';
import { api } from '@/lib/client';

type Reply = { topic: string; answer: string; by: 'rule' | 'model' | 'fallback' };

const BY_LABEL: Record<Reply['by'], string> = {
  rule: 'إجابة من قاعدة ثابتة في النظام',
  model: 'إجابة من المساعد الآلي',
  fallback: 'لا توجد إجابة محفوظة لهذا السؤال',
};

const SUGGESTIONS = ['حالة طلبي', 'المتبقي في حسابي', 'مواعيدي القادمة', 'التحضير للتحليل'];

export default function PatientAssistantPage() {
  const [question, setQuestion] = useState('');
  const [thread, setThread] = useState<{ q: string; reply: Reply }[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const ask = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const reply = await api<Reply>('/api/patient/assistant', { method: 'POST', body: { question: q } });
      setThread(t => [{ q, reply }, ...t]);
      setQuestion('');
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[720px]">
      <div className="rounded-2xl border border-line bg-card p-5">
        <div className="text-lg font-bold text-ink">استقبال المعمل</div>
        <p className="mt-1 text-sm text-soft">
          يسأل عن بياناتك أنت فقط: طلباتك، وفاتورتك، ومواعيدك. وليس طبيباً، ولا يفسّر نتيجة.
        </p>

        {/* the policy, before the question: what it answers, and what it will not do */}
        <div className="mt-4 rounded-xl border border-line bg-page px-4 py-3 text-xs leading-6 text-soft">
          <div className="font-bold text-ink">ما يستطيع الإجابة عنه</div>
          <div>حالة طلبك، والمتبقي في حسابك، ومواعيدك القادمة، والتحضير للتحليل، وبيانات المعمل.</div>
          <div className="mt-2 font-bold text-ink">ما لا يفعله</div>
          <div>
            لا يفسّر نتيجة ولا يقول إن كانت مرتفعة أو منخفضة أو طبيعية — التفسير للطبيب الذي طلب التحليل أو
            للمعمل. ولا يرسل رسالة ولا يحجز موعداً: هذا يفعله شخص مسؤول.
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {SUGGESTIONS.map(s => (
            <button
              key={s}
              type="button"
              onClick={() => ask(s)}
              className="rounded-xl border border-line px-3 py-1.5 text-xs font-bold text-soft hover:text-ink"
            >
              {s}
            </button>
          ))}
        </div>

        <form
          className="mt-4 flex items-end gap-2"
          onSubmit={e => { e.preventDefault(); ask(question); }}
        >
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-xs font-bold text-soft">سؤالك</span>
            <input
              value={question}
              onChange={e => setQuestion(e.target.value)}
              placeholder="مثال: حالة طلبي"
              className="w-full rounded-xl border border-line bg-page px-3 py-2 text-sm text-ink"
            />
          </label>
          <button
            type="submit"
            disabled={busy || !question.trim()}
            className="rounded-xl border border-line px-4 py-2 text-sm font-bold text-ink disabled:text-soft"
          >
            {busy ? 'جارٍ…' : 'اسأل'}
          </button>
        </form>

        {failed && (
          <div className="mt-3 rounded-xl border border-warn bg-warn-fill px-3 py-2 text-xs text-warn-ink">
            تعذر الوصول إلى المساعد الآن. حاول مرة أخرى، أو اتصل بالمعمل.
          </div>
        )}

        <div className="mt-5 space-y-3">
          {thread.length === 0 && (
            <div className="text-xs text-soft">لم تسأل بعد. ابدأ بأحد الأسئلة أعلاه.</div>
          )}
          {thread.map((entry, i) => (
            <div key={i} className="rounded-xl border border-line bg-page p-3">
              <div className="text-xs font-bold text-soft">سؤالك</div>
              <div className="text-sm text-ink">{entry.q}</div>
              <div className="mt-2 text-xs font-bold text-soft">{BY_LABEL[entry.reply.by]}</div>
              <div className="text-sm leading-7 text-ink">{entry.reply.answer}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
