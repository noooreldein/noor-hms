'use client';
import React from 'react';

export function Table<T>({ cols, rows, render, empty = 'لا توجد بيانات بعد' }: {
  cols: string[];
  rows: T[];
  render: (row: T) => React.ReactNode[];
  empty?: string;
}) {
  if (!rows.length) return <div className="py-10 text-center text-sm text-slate-500">{empty}</div>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead><tr>{cols.map(c => <th key={c} className="th">{c}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="hover:bg-brand-50/60">{render(r)}</tr>)}</tbody>
      </table>
    </div>
  );
}
