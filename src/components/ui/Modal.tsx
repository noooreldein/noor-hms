'use client';
import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ico } from '@/components/ui/Icon';

/**
 * One dialog, used by every screen.
 *
 * A dialog that does not manage focus is a dialog a keyboard user cannot leave: the first Tab
 * used to move out of it into the page behind, Escape closed it and dropped focus wherever the
 * Tab had wandered, and nothing announced itself as a dialog at all. So this one declares
 * itself (role, aria-modal, a label tied to its title), puts focus inside on open, keeps Tab
 * inside while it is open, and gives focus back to whatever opened it on close.
 *
 * Focus lands on the first field, not on the first button: in a confirmation dialog the first
 * button is often the destructive one, and a dialog that arms «حذف» on Enter is worse than one
 * that is merely awkward.
 */
export function Modal({ title, onClose, children, width = 520 }: {
  title: string; onClose: () => void; children: React.ReactNode; width?: number;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  // A dialog is painted into <body>, not where it is written. Any ancestor with a transform or
  // `will-change` (the reveal wrapper on every page) becomes the containing block for a fixed
  // child, so the backdrop covered only the page's content box and the panel was clipped at its
  // bottom — the white band under a half-drawn overlay. A portal has no such ancestor.
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => { setHost(document.body); }, []);
  const opener = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    opener.current = (document.activeElement as HTMLElement | null) ?? null;
    const node = box.current;
    const firstField = node?.querySelector<HTMLElement>(
      'input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])',
    );
    (firstField ?? node)?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
      if (e.key !== 'Tab' || !node) return;
      const items = [...node.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )].filter(el => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === node)) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      // focus goes back to the control that opened the dialog, not to wherever Tab left it
      opener.current?.focus?.();
    };
  }, [onClose]);

  if (!host) return null;

  return createPortal((
    <div className="overlay-backdrop fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
      onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className="overlay-panel max-h-[90vh] w-full overflow-y-auto rounded-2xl bg-surface p-6 shadow-float outline-none"
        style={{ maxWidth: width }}>
        <div className="mb-3 flex items-center justify-between">
          <h3 id={titleId} className="text-base font-bold">{title}</h3>
          <button onClick={onClose} aria-label="إغلاق" title="إغلاق" className="text-soft hover:text-ink"><Ico name="close" className="h-4 w-4" /></button>
        </div>
        {children}
      </div>
    </div>
  ), host);
}
