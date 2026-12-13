import React from 'react';

const tones: Record<string, string> = {
  primary: 'bg-brand-50 text-brand-700',
  green: 'bg-emerald-50 text-emerald-700',
  red: 'bg-red-50 text-red-600',
  amber: 'bg-amber-50 text-amber-600',
  blue: 'bg-sky-50 text-sky-700',
  gray: 'bg-slate-100 text-slate-600',
};

export function Badge({ tone = 'gray', children }: { tone?: keyof typeof tones; children: React.ReactNode }) {
  return <span className={`badge ${tones[tone]}`}>{children}</span>;
}

export const statusBadge = (s: string): { tone: keyof typeof tones; label: string } => ({
  SCHEDULED: { tone: 'blue', label: 'محجوز' },
  // a finished visit is closed, not work to do — plain ink, like a cancellation
  COMPLETED: { tone: 'gray', label: 'تم' },
  // a cancellation is closed — nobody has to act on it, so it earns neutral ink;
  // a no-show still needs a phone call and a new slot, which is what amber is for
  CANCELLED: { tone: 'gray', label: 'ملغي' },
  NO_SHOW: { tone: 'amber', label: 'لم يحضر' },
  // paid in full is closed, like a completed visit — plain ink
  PAID: { tone: 'gray', label: 'مدفوعة' },
  // an invoice that is not fully paid is a receivable, not a fault: with no
  // due date on invoices nothing here can be late, so neither earns a colour
  PARTIAL: { tone: 'gray', label: 'مدفوعة جزئياً' },
  UNPAID: { tone: 'gray', label: 'غير مدفوعة' },
}[s] ?? { tone: 'gray', label: s });
