'use client';
import { CountUp, type CountFormat } from './CountUp';

/**
 * One figure on a KPI card.
 *
 * The card takes a number, not a formatted string: a string cannot count up, cannot align
 * its digits, and cannot decide its own ink. Formatting lives in CountUp, so every card on
 * every screen counts and formats the same way, and a card with nothing to show says so
 * with a dash rather than with an empty box.
 */
export function StatCard({ label, value, format = 'int', sub, icon, tone = 'text-ink', compact = false }: {
  label: string;
  value: number | null;
  format?: CountFormat;
  sub?: string;
  icon?: string;
  tone?: string;
  /** a row that carries five cards instead of four: the figure steps down so the widest
   *  amount still fits the narrower card at 1366 and above, where the fifth card appears */
  compact?: boolean;
}) {
  return (
    <div className="kpi group flex items-start gap-3.5 transition hover:-translate-y-0.5 hover:shadow-md">
      {icon && (
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-xl transition group-hover:scale-105">
          {icon}
        </div>
      )}
      <div className="min-w-0">
        <div className="text-xs font-semibold text-soft">{label}</div>
        <div className={`mt-1 whitespace-nowrap font-extrabold tabular-nums ${compact ? 'text-lg sm:text-xl' : 'text-lg sm:text-2xl'} ${tone}`}>
          {value == null ? '—' : <CountUp value={value} format={format} stackUnit={compact && format === 'money'} />}
        </div>
        {sub && <div className="mt-0.5 text-[11.5px] text-soft">{sub}</div>}
      </div>
    </div>
  );
}
