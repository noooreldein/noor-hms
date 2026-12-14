'use client';
import { fmtDate, fmtTime } from '@/lib/format';
import { Ico } from '@/components/ui/Icon';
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
          {onBack && <button onClick={onBack} className="text-soft hover:text-soft lg:hidden">→</button>}
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 font-bold text-primary-700">
            {title.charAt(0)}
          </div>
          <div>
            <div className="text-sm font-bold">{title}</div>
            {subtitle && <div className="text-[11px] text-soft">{subtitle}</div>}
          </div>
        </div>
        <span className="badge bg-ok-fill text-ok-ink"><span className="inline-block h-1.5 w-1.5 rounded-full bg-current align-middle" /> متصل</span>
      </div>
      <div ref={boxRef} className="flex-1 space-y-2 overflow-y-auto bg-canvas/60 p-4">
        {messages.map(m => {
          const mine = m.senderType === meSide;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${mine ? 'rounded-ee-sm bg-primary-600 text-primary-ink' : 'rounded-es-sm bg-surface border border-line'}`}>
                <div className="whitespace-pre-wrap break-words">{m.body}</div>
                <div className={`mt-1 text-[10px] ${mine ? 'text-primary-ink/60' : 'text-soft'}`}>
                  {/* the time and its tick are one left-to-right unit: unisolated in an
                      RTL bubble the neutral tick jumps to the wrong side of the digits */}
                  {`\u2066${fmtTime(m.createdAt)}${mine ? (m.readAt ? ' ✓✓' : ' ✓') : ''}\u2069`}
                </div>
              </div>
            </div>
          );
        })}
        {!messages.length && (
          <div className="pt-10 text-center text-xs text-soft">ابدأ المحادثة — اكتب رسالة</div>
        )}
      </div>
      <div className="flex gap-2 border-t border-line p-3">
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
    return <div className="card p-10 text-center text-sm text-soft">لا محادثات بعد</div>;
  }
  return (
    <div className="card overflow-hidden">
      {threads.map(t => (
        <button key={t.id} onClick={() => onPick(t)}
          className={`flex w-full flex-col gap-0.5 border-b border-line px-4 py-3 text-start transition last:border-0 hover:bg-primary-50/50 ${activeId === t.id ? 'bg-primary-50' : ''}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-bold">{renderTitle(t)}</span>
            {t.unread > 0 && <span className="shrink-0 rounded-full bg-bad px-1.5 py-0.5 text-[10px] font-bold text-primary-ink">{t.unread}</span>}
          </div>
          <div className="truncate text-xs text-soft">{t.preview || '—'}</div>
          <div className="text-[10px] text-soft"><DateText value={t.lastMessageAt} /></div>
        </button>
      ))}
    </div>
  );
}
