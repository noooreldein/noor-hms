'use client';
import { useEffect, useRef, useState } from 'react';
import { ddMmYyyyToIso, isoToDdMmYyyy } from '@/lib/format';

/** The field shows the day the way the rest of the clinic reads it. */
const display = (iso: string | null | undefined) => isoToDdMmYyyy(iso);

/**
 * A date field that shows its format.
 *
 * `<input type="date">` renders in the browser's locale, so the same field is
 * mm/dd/yyyy on one machine and dd/mm/yyyy on the next, and neither matches the
 * PDF the clinic prints. This field shows `DD/MM/YYYY` — the printed format —
 * and still accepts Arabic-Indic digits, which are folded to ASCII before
 * parsing. Its placeholder is Arabic too: it is the first thing read in the
 * field, and an English hint inside an Arabic dialog reads like a stray.
 *
 * `value` and `onChange` speak ISO `yyyy-mm-dd`, which is what the API stores.
 */
export function DateField({
  value, onChange, id, disabled = false, placeholder = 'يوم/شهر/سنة', className = '',
}: {
  value: string | null | undefined;
  onChange: (iso: string) => void;
  id?: string;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const [text, setText] = useState(display(value));
  const [invalid, setInvalid] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => { setText(display(value)); setInvalid(false); }, [value]);

  const commit = (raw: string) => {
    const iso = ddMmYyyyToIso(raw);
    if (iso === null) { setInvalid(true); return; }
    setInvalid(false);
    setText(iso ? display(iso) : '');
    onChange(iso);
  };

  return (
    <div className={`flex items-stretch gap-1 ${className}`}>
      <input
        id={id}
        className={`inp font-mono ${invalid ? 'border-bad' : ''}`}
        dir="ltr"
        inputMode="numeric"
        placeholder={placeholder}
        value={text}
        disabled={disabled}
        title="التاريخ بصيغة يوم/شهر/سنة — نفس صيغة الطباعة"
        onChange={e => setText(e.target.value)}
        onBlur={e => commit(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') commit((e.target as HTMLInputElement).value); }}
      />
      <button
        type="button"
        className="btn-outline btn-sm shrink-0 px-2"
        title="اختيار من التقويم"
        disabled={disabled}
        onClick={() => {
          const el = picker.current;
          if (!el) return;
          if (typeof el.showPicker === 'function') el.showPicker();
          else el.click();
        }}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" /></svg>
      </button>
      <input
        ref={picker}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        value={value ?? ''}
        onChange={e => commit(isoToDdMmYyyy(e.target.value))}
      />
    </div>
  );
}
