import React from 'react';

/**
 * A person's name, as one unit.
 *
 * A name is not text that flows: «أحمد سمير عبد الحميد» broke between «عبد» and «الحميد» in a transfer
 * row at 390, which reads as two people or as a name the system got wrong. «عبد الله» is one name in
 * Arabic, and a system that splits it is telling the person at the desk something false.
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
