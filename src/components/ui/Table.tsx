'use client';
import React from 'react';

/**
 * `headClasses` lets a page drop a column on a narrow screen (pass
 * `hidden sm:table-cell`) — the cell for it is the page's own <td>, so the same
 * class goes there. A desk screen on a phone keeps the columns it acts on and
 * hides the ones it only reads.
 */
export function Table<T>({ cols, rows, render, empty = 'لا توجد بيانات بعد', headClasses = [] }: {
  cols: string[];
  rows: T[];
  render: (row: T) => React.ReactNode[];
  empty?: string;
  headClasses?: string[];
}) {
  if (!rows.length) return <div className="py-10 text-center text-sm text-slate-500">{empty}</div>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead><tr>{cols.map((c, i) => <th key={c} className={`th ${headClasses[i] ?? ''}`}>{c}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="hover:bg-primary-50/60">{render(r)}</tr>)}</tbody>
      </table>
    </div>
  );
}
