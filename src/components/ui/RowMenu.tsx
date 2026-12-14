'use client';
import { useEffect, useRef, useState } from 'react';
import { Ico } from '@/components/ui/Icon';

/** The actions of one row, behind one button.
 *
 *  A destructive action does not belong on every row as a filled red button: nine
 *  rows of red read as nine alarms, and the one that matters is invisible among
 *  them. It belongs in a menu, after the harmless actions, and it names the record
 *  it will act on — «حذف حسين عادل», not «حذف» — because a menu floats over other
 *  rows and the person clicking needs to be sure which one they are about to lose.
 */
export interface RowAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  /** a destructive or irreversible action: shown apart, always last */
  dangerous?: boolean;
}

export function RowMenu({ actions, label = 'إجراءات الصف', heading }: {
  actions: RowAction[];
  label?: string;
  heading?: string;
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    // focus follows the menu: a keyboard user who opens it with Enter lands on its first
    // action instead of having to Tab past everything else on the row
    const items = () => [...(box.current?.parentElement?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    items()[0]?.focus();
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        // and it comes back to the control that opened it, not to the top of the page
        trigger.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!actions.length) return null;
  const ordered = [...actions.filter(a => !a.dangerous), ...actions.filter(a => a.dangerous)];

  return (
    <div ref={box} className="relative inline-block">
      <button ref={trigger} className="btn-outline btn-sm" aria-label={label} aria-haspopup="menu" aria-expanded={open}
        onClick={() => {
          // fixed, not absolute: the menu lives inside a table that scrolls sideways on a
          // phone, and an absolutely positioned panel is clipped by that scroller — the
          // control opens and nothing appears, which is worse than no control at all
          const r = trigger.current?.getBoundingClientRect();
          if (r) setAt({ top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - 176)) });
          setOpen(o => !o);
        }} style={{ minWidth: 36 }}><Ico name="more" className="h-4 w-4" /></button>
      {open && (
        <div role="menu" className="menu-panel"
          style={{
            position: 'fixed', top: at?.top ?? 0, left: at?.left ?? 0, zIndex: 200,
            background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--r-2)',
            boxShadow: 'var(--shadow-float)', minWidth: 150, padding: 4, display: 'grid', gap: 2,
          }}>
          {heading && (
            <div style={{ fontSize: 'var(--t-xs)', color: 'var(--soft)', padding: '4px 8px 6px', borderBottom: '1px solid var(--line)', marginBottom: 2 }}>
              {heading}
            </div>
          )}
          {ordered.map(a => (
            <button key={a.label} role="menuitem" disabled={a.disabled} title={a.title}
              onClick={() => { setOpen(false); trigger.current?.focus(); a.onClick(); }}
              className={`block w-full rounded-md px-2 py-1.5 text-start text-xs font-semibold disabled:opacity-45 ${
                a.dangerous ? 'text-bad-ink hover:bg-bad-fill' : 'text-ink hover:bg-canvas'
              }`}>
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
