/**
 * Calendar helpers used across the dashboard.
 *
 * The formatting functions delegate to `format.ts`, which is the one place that
 * decides how a date looks: dd/mm/yyyy, Western digits, the same format the
 * printed invoices and prescriptions use. Nothing here calls
 * `toLocaleDateString`, because that follows the browser's locale and shows a
 * different date to two receptionists looking at the same row.
 */
export { fmtDateTime, fmtTime, fmtInt, todayIsoInZone } from './format';
import { fmtDate as formatDate } from './format';

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function startOfDay(d = new Date()): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function endOfDay(d = new Date()): Date {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

/** 07/12/2026 — re-exported under the name the screens already use. */
export const fmtDate = formatDate;

export function monthKey(d: Date | string): string {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`;
}
