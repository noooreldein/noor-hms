import React from 'react';

/**
 * A person's name, as one unit.
 *
 * A name is not text that flows: «أحمد سمير عبد الحميد» broke between «عبد» and «الحميد» in a transfer
 * row at 390, which reads as two people or as a name the system got wrong. «عبد الله» is one name in
 * Arabic, and a system that splits it is telling the person at the desk something false.
 *
 * So a name never breaks inside itself: nowrap keeps it on one line, and when the column is too narrow
 * the name truncates with an ellipsis and keeps the whole string in `title`, where the desk can read it
 * on hover and a screen reader still announces it. Shrinking was the other option; it changes the type
 * size row to row, which reads as a mistake rather than as a long name.
 *
 * A test name is not a person: «الهيموجلوبين السكري» may wrap at its space, and it does.
 */
export function PersonName({ name, className = '' }: { name: string | null | undefined; className?: string }) {
  if (!name) return <span className={className}>—</span>;
  return (
    <span dir="auto" title={name} className={`inline-block max-w-full truncate align-bottom ${className}`.trim()}>
      {name}
    </span>
  );
}
