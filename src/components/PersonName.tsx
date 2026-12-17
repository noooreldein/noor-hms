import React from 'react';

/**
 * A person's name, as one unit.
 *
 * The rule, corrected by the owner after the first version was too strong: a name must be fully
 * readable, it may wrap between its words, it must not be truncated on a touch screen, and it must not
 * break inside a word. The defect was never the wrap — «أحمد سمير عبد» on one line and «الحميد» on the
 * next is perfectly readable — it was that the wrap came with an ellipsis, so the reader got «أحمد سمير
 * عبد الح...» and never learned the rest of the name.
 *
 * On a desk the name stays on one line and truncates with an ellipsis, keeping the whole string in
 * `title` for a hover and for a screen reader. On a phone there is no hover: a truncated name is a name
 * nobody can read, and two patients called «أحمد سمير عبد الحميد» and «أحمد سمير عبد الحكيم» truncate
 * identically while someone is picking tubes off a rack. So a narrow screen wraps the name onto a second
 * line — a list row can afford the height — and the whole name is on the screen.
 *
 * A test name is not a person: «الهيموجلوبين السكري» may wrap at its space, and it does.
 */
export function PersonName({ name, className = '' }: { name: string | null | undefined; className?: string }) {
  if (!name) return <span className={className}>—</span>;
  return (
    <span dir="auto" title={name} className={`inline-block max-w-full align-bottom whitespace-normal sm:truncate ${className}`.trim()}>
      {name}
    </span>
  );
}
