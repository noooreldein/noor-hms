'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, listOf } from '@/lib/client';
import { ChatWindow, ThreadList } from '@/components/chat/Chat';
import { doctorName } from '@/lib/format';

export default function PatientMessagesPage() {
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
      <h1 className="mb-6 text-xl font-extrabold">رسائلي مع الأطباء</h1>
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="max-h-[calc(100vh-9rem)] overflow-y-auto lg:pr-1">
          <ThreadList threads={threads} activeId={active ?? undefined} onPick={t => setActive(t.id)}
            renderTitle={t => doctorName(t.doctor)} />
        </div>
        {activeThread ? (
          <ChatWindow
            threadId={activeThread.id}
            meSide="PATIENT"
            title={doctorName(activeThread.doctor)}
            subtitle={`${activeThread.clinic} · ${activeThread.specialty}`}
            onBack={() => setActive(null)}
          />
        ) : (
          <div className="card flex min-h-[320px] items-center justify-center text-sm text-slate-500">
            اختر محادثة من القائمة — أو احجز دكتوراً وابدأ الكلام
          </div>
        )}
      </div>
    </>
  );
}
