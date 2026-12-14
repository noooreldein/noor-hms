'use client';
import { createContext, useCallback, useContext, useState } from 'react';

type Kind = 'ok' | 'err';
const Ctx = createContext<{ toast: (m: string, k?: Kind) => void }>({ toast: () => {} });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: string; kind: Kind }[]>([]);
  const toast = useCallback((msg: string, kind: Kind = 'ok') => {
    const id = Date.now() + Math.random();
    setItems(t => [...t, { id, msg, kind }]);
    setTimeout(() => setItems(t => t.filter(x => x.id !== id)), 3000);
  }, []);
  return (
    <Ctx.Provider value={{ toast }}>
      {children}
      <div className="fixed bottom-5 start-5 z-[100] flex flex-col gap-2">
        {items.map(t => (
          <div key={t.id}
            className={`toast-in rounded-xl px-4 py-3 text-sm text-primary-ink shadow-lg ${t.kind === 'err' ? 'bg-bad' : 'bg-inverse'}`}>
            {t.msg}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
