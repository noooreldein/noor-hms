'use client';
import React from 'react';

/**
 * `headClasses` lets a page drop a column on a narrow screen (pass
 * `hidden sm:table-cell`) — the cell for it is the page's own <td>, so the same
 * class goes there. A desk screen on a phone keeps the columns it acts on and
 * hides the ones it only reads.
 */
export function Table<T>({ cols, rows, render, empty = 'لا توجد بيانات بعد', headClasses = [], onRowClick }: {
  /** A column head is usually a word; a sortable one carries its own control, so a
   *  header can be a node. Keys are positional, since a node has no stable key. */
  cols: React.ReactNode[];
  rows: T[];
  render: (row: T) => React.ReactNode[];
  empty?: string;
  headClasses?: string[];
  /** A list of records opens them: the whole row is a target, not only the name. */
  onRowClick?: (row: T) => void;
}) {
  if (!rows.length) return <div className="py-10 text-center text-sm text-soft">{empty}</div>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead><tr>{cols.map((c, i) => <th key={i} className={`th ${headClasses[i] ?? ''}`}>{c}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => (
          // every table sweeps in row by row with the divisor stagger, so the motion language
          // reaches the list screens too rather than only the ones with counters and charts
          <tr key={i} className={`row-in hover:bg-primary-50/60 ${onRowClick ? 'cursor-pointer' : ''}`}
            style={{ ['--reveal-i' as string]: i, ['--reveal-count' as string]: rows.length }}
            onClick={onRowClick ? (e) => {
              // the row opens its record, but not when the click was aimed at something
              // inside it: an edit button, the row menu, or a link the person wanted
              const el = e.target as HTMLElement | null;
              if (el?.closest?.('a,button,input,select,textarea,[role="menu"],[data-no-row-click]')) return;
              onRowClick(r);
            } : undefined}>
            {render(r)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
