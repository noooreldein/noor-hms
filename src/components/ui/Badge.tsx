import React from 'react';

/**
 * Badge tones are the Madar state triples: base / fill / ink. The accent is
 * deliberately absent — a status is never the product's accent colour, or a
 * settled invoice starts to look like a button.
 *
 * `blue` used to mean "booked". Booking is not work to do, so it is neutral now;
 * the label («محجوز») is what tells it apart from «تم», not a hue.
 */
const tones: Record<string, string> = {
  primary: 'bg-primary-soft text-primary-text',
  green: 'bg-ok-fill text-ok-ink',
  red: 'bg-bad-fill text-bad-ink',
  amber: 'bg-warn-fill text-warn-ink',
  blue: 'bg-canvas text-ink border border-line',
  gray: 'bg-canvas text-soft border border-line',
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
  // money still owed is work to do, so both of these carry amber while the
  // closed state above stays grey; red is kept for a date that has passed
  PARTIAL: { tone: 'amber', label: 'مدفوعة جزئياً' },
  UNPAID: { tone: 'amber', label: 'غير مدفوعة' },
}[s] ?? { tone: 'gray', label: s });
