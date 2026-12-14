'use client';
import { fmtDate, fmtTime } from '@/lib/format';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, listOf } from '@/lib/client';
import { useToast } from '@/components/ui/Toast';
import { DateText } from '@/components/Unit';

/**
 * Live chat over HTTP polling (works on serverless — no websocket infra needed).
 * Polls new messages every 3s while the thread is open.
 */
export function ChatWindow({ threadId, meSide, title, subtitle, onBack }: {
  threadId: string;
  meSide: 'DOCTOR' | 'PATIENT';
  title: string;
  subtitle?: string;
  onBack?: () => void;
}) {
  const [messages, setMessages] = useState<any[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const lastAt = useRef<string>('');
  const boxRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  const scroll = () => requestAnimationFrame(() => {
    if (boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight;
  });

  const poll = useCallback(async (initial = false) => {
    try {
      const url = `/api/chat/threads/${threadId}/messages${lastAt.current ? `?after=${encodeURIComponent(lastAt.current)}` : ''}`;
      // the endpoint answers with a page envelope; reading it as an array left
      // this thread permanently empty
      const fresh = listOf<any>(await api<any>(url));
      if (fresh.length) {
        setMessages(m => initial ? fresh : [...m, ...fresh]);
        lastAt.current = fresh[fresh.length - 1].createdAt;
        scroll();
      }
    } catch { /* transient */ }
  }, [threadId]);

  useEffect(() => {
    lastAt.current = '';
    setMessages([]);
    poll(true);
    const t = setInterval(() => poll(), 3000);
    return () => clearInterval(t);
  }, [poll]);

  const send = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      const msg = await api(`/api/chat/threads/${threadId}/messages`, { method: 'POST', body: { body: text } });
      setMessages(m => [...m, msg]);
      lastAt.current = msg.createdAt;
      setText('');
      scroll();
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setSending(false); }
  };

  return (
    <div className="card flex h-[calc(100vh-7rem)] flex-col">
      <div className="card-head">
        <div className="flex items-center gap-3">
          {onBack && <button onClick={onBack} className="text-slate-400 hover:text-slate-600 lg:hidden">→</button>}
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 font-bold text-primary-700">
            {title.charAt(0)}
          </div>
          <div>
            <div className="text-sm font-bold">{title}</div>
            {subtitle && <div className="text-[11px] text-slate-500">{subtitle}</div>}
          </div>
        </div>
        <span className="badge bg-emerald-50 text-emerald-700">● متصل</span>
      </div>
      <div ref={boxRef} className="flex-1 space-y-2 overflow-y-auto bg-slate-50/60 p-4">
        {messages.map(m => {
          const mine = m.senderType === meSide;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${mine ? 'rounded-ee-sm bg-primary-600 text-white' : 'rounded-es-sm bg-white border border-slate-200'}`}>
                <div className="whitespace-pre-wrap break-words">{m.body}</div>
                <div className={`mt-1 text-[10px] ${mine ? 'text-white/60' : 'text-slate-400'}`}>
                  {/* the time and its tick are one left-to-right unit: unisolated in an
                      RTL bubble the neutral tick jumps to the wrong side of the digits */}
                  {`\u2066${fmtTime(m.createdAt)}${mine ? (m.readAt ? ' ✓✓' : ' ✓') : ''}\u2069`}
                </div>
              </div>
            </div>
          );
        })}
        {!messages.length && (
          <div className="pt-10 text-center text-xs text-slate-400">ابدأ المحادثة — اكتب رسالة</div>
        )}
      </div>
      <div className="flex gap-2 border-t border-slate-200 p-3">
        <input
          className="inp"
          placeholder="اكتب رسالتك..."
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), send())}
        />
        <button className="btn-primary shrink-0" onClick={send} disabled={sending || !text.trim()}>إرسال</button>
      </div>
    </div>
  );
}

export function ThreadList({ threads, activeId, onPick, renderTitle }: {
  threads: any[];
  activeId?: string;
  onPick: (t: any) => void;
  renderTitle: (t: any) => string;
}) {
  if (!threads.length) {
    return <div className="card p-10 text-center text-sm text-slate-500">لا محادثات بعد</div>;
  }
  return (
    <div className="card overflow-hidden">
      {threads.map(t => (
        <button key={t.id} onClick={() => onPick(t)}
          className={`flex w-full flex-col gap-0.5 border-b border-slate-100 px-4 py-3 text-start transition last:border-0 hover:bg-primary-50/50 ${activeId === t.id ? 'bg-primary-50' : ''}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-bold">{renderTitle(t)}</span>
            {t.unread > 0 && <span className="shrink-0 rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white">{t.unread}</span>}
          </div>
          <div className="truncate text-xs text-slate-500">{t.preview || '—'}</div>
          <div className="text-[10px] text-slate-400"><DateText value={t.lastMessageAt} /></div>
        </button>
      ))}
    </div>
  );
}
