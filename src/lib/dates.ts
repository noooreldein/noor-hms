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

export function fmtDateTime(d: Date | string): string {
  const x = new Date(d);
  return x.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }) +
    ' · ' + x.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}

export function fmtDate(d: Date | string): string {
  return new Date(d).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function monthKey(d: Date | string): string {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`;
}
