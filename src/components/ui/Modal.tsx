'use client';
import React, { useEffect } from 'react';

export function Modal({ title, onClose, children, width = 520 }: {
  title: string; onClose: () => void; children: React.ReactNode; width?: number;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
      onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-2xl bg-surface p-6 shadow-float" style={{ maxWidth: width }}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-bold">{title}</h3>
          <button onClick={onClose} className="text-lg text-soft hover:text-soft">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
