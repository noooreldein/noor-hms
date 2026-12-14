import React from 'react';

/**
 * A status badge: a state triple from the token block, carried by fill and ink,
 * and — where hue alone is not enough — by form.
 *
 * Colour used to separate «محجوز» from «تم» from «ملغي». Under the rule that
 * colour marks work to do, none of the three is work: booked is nothing yet,
 * completed and cancelled are closed. Taking the hue away left three identical
 * pills, which a receptionist cannot scan at 9am, so the difference moved to
 * shape — a filled pill with a check for done, an outline for booked, plain
 * muted text for cancelled. One definition, every screen.
 */
const tones: Record<string, { fill: string; ink: string }> = {
  primary: { fill: 'bg-primary-soft', ink: 'text-primary-text' },
  green: { fill: 'bg-ok-fill', ink: 'text-ok-ink' },
  red: { fill: 'bg-bad-fill', ink: 'text-bad-ink' },
  amber: { fill: 'bg-warn-fill', ink: 'text-warn-ink' },
  blue: { fill: 'bg-canvas', ink: 'text-ink' },
  gray: { fill: 'bg-canvas', ink: 'text-soft' },
};

export type BadgeShape = 'pill' | 'outline' | 'text';

export function Badge({ tone = 'gray', shape = 'pill', children }: {
  tone?: keyof typeof tones;
  shape?: BadgeShape;
  children: React.ReactNode;
}) {
  const t = tones[tone] ?? tones.gray;
  const form =
    shape === 'pill' ? `${t.fill} ${t.ink} border border-transparent`
    : shape === 'outline' ? `bg-transparent ${t.ink} border border-line`
    : `bg-transparent ${t.ink} border border-transparent px-0`;
  return <span className={`badge ${form}`}>{children}</span>;
}

type Status = { tone: keyof typeof tones; shape: BadgeShape; label: string };

const STATUSES: Record<string, Status> = {
  // booked: nothing has happened yet, so it is an outline rather than a fill
  SCHEDULED: { tone: 'blue', shape: 'outline', label: 'محجوز' },
  // a finished visit is closed, not work to do — filled neutral with a check, so
  // it reads as done at a glance without borrowing a state colour
  COMPLETED: { tone: 'gray', shape: 'pill', label: '✓ تم' },
  // cancelled is closed and needs nobody: muted text, no pill at all
  CANCELLED: { tone: 'gray', shape: 'text', label: 'ملغي' },
  // a no-show still needs a phone call and a new slot — that is work
  NO_SHOW: { tone: 'amber', shape: 'outline', label: 'لم يحضر' },
  // paid in full is closed, like a completed visit — plain ink
  PAID: { tone: 'gray', shape: 'pill', label: '✓ مدفوعة' },
  // money still owed is work to do
  PARTIAL: { tone: 'amber', shape: 'outline', label: 'مدفوعة جزئياً' },
  UNPAID: { tone: 'amber', shape: 'outline', label: 'غير مدفوعة' },
};

export const statusBadge = (s: string): Status =>
  STATUSES[s] ?? { tone: 'gray', shape: 'text', label: s };
