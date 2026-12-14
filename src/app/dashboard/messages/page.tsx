'use client';
import { doctorName } from '@/lib/format';
import { useCallback, useEffect, useState } from 'react';
import { api, listOf } from '@/lib/client';
import { ChatWindow, ThreadList } from '@/components/chat/Chat';

export default function ClinicMessagesPage() {
  const [threads, setThreads] = useState<any[]>([]);
  const [active, setActive] = useState<string | null>(null);

  const load = useCallback(() => {
    api('/api/chat/threads').then(r => setThreads(listOf(r))).catch(() => {});
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [load]);

  const activeThread = threads.find(t => t.id === active);

  return (
    <>
      <h1 className="mb-1 text-xl font-extrabold">رسائل المرضى</h1>
      <p className="mb-5 text-xs text-slate-500">شات مباشر مع مرضاك — الحجز الأونلاين يفتح المحادثة تلقائياً</p>
      {/* a chat screen fills the window: the list is a column, the conversation
          takes the rest and its composer sits at the bottom, and on a phone the
          conversation replaces the list rather than sharing 390px with it */}
      <div className="grid h-[calc(100vh-13.5rem)] gap-4 lg:h-[calc(100vh-9.5rem)] lg:grid-cols-[320px_1fr]">
        <div className={`${activeThread ? 'hidden lg:block' : ''} max-h-[calc(100vh-11rem)] overflow-y-auto lg:h-full lg:max-h-none lg:pr-1`}>
          <ThreadList threads={threads} activeId={active ?? undefined} onPick={t => setActive(t.id)}
            renderTitle={t => `${t.patient} — ${doctorName(t.doctor)}`} />
        </div>
        {activeThread ? (
          <div className="h-full min-h-0 [&>div]:h-full [&>div]:min-h-0">
          <ChatWindow
            threadId={activeThread.id}
            meSide="DOCTOR"
            title={activeThread.patient}
            subtitle={`${doctorName(activeThread.doctor)} · ${activeThread.clinic}`}
            onBack={() => setActive(null)}
          />
          </div>
        ) : (
          <div className="card hidden h-full items-center justify-center text-sm text-slate-500 lg:flex">
            اختر مريضاً من القائمة للرد عليه
          </div>
        )}
      </div>
    </>
  );
}
