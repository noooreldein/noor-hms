import { describe, expect, it } from 'vitest';
import { monthlyRevenue, summarizeByDoctor, summarizePayments } from '../reports';

const at = (iso: string) => new Date(`${iso}T10:00:00Z`);

describe('reports are computed from payments', () => {
  it('splits the day by method and counts cash handed over', () => {
    const totals = summarizePayments([
      { amountMinor: 20000, method: 'CASH', receivedAt: at('2026-12-07'), tenderedMinor: 50000, changeMinor: 30000 },
      { amountMinor: 15000, method: 'CARD', receivedAt: at('2026-12-07') },
      { amountMinor: 5000, method: 'CASH', receivedAt: at('2026-12-07'), tenderedMinor: 5000, changeMinor: 0 },
    ]);
    expect(totals.totalMinor).toBe(40000);
    expect(totals.count).toBe(3);
    expect(totals.cashMinor).toBe(55000);
    expect(totals.changeMinor).toBe(30000);
    expect(totals.byMethod.map(m => [m.method, m.totalMinor, m.count])).toEqual([
      ['CASH', 25000, 2],
      ['CARD', 15000, 1],
    ]);
  });

  it('sums per doctor and keeps the rows adding up to the total', () => {
    const rows = summarizeByDoctor([
      { amountMinor: 30000, method: 'CASH', receivedAt: at('2026-12-07'), doctorId: 'd1', invoiceId: 'i1' },
      { amountMinor: 20000, method: 'CASH', receivedAt: at('2026-12-07'), doctorId: 'd1', invoiceId: 'i2' },
      { amountMinor: 10000, method: 'CARD', receivedAt: at('2026-12-07'), doctorId: null, invoiceId: 'i3' },
    ], [{ id: 'd1', name: 'د. سارة' }]);

    expect(rows[0]).toMatchObject({ doctorId: 'd1', name: 'د. سارة', collectedMinor: 50000, payments: 2, invoices: 2 });
    expect(rows[1]).toMatchObject({ doctorId: null, name: 'بدون طبيب', collectedMinor: 10000 });
    expect(rows.reduce((s, r) => s + r.collectedMinor, 0)).toBe(60000);
  });

  it('buckets revenue by month and ignores months outside the window', () => {
    const months = ['2026-10', '2026-11', '2026-12'];
    const rows = monthlyRevenue([
      { amountMinor: 10000, method: 'CASH', receivedAt: at('2026-11-02') },
      { amountMinor: 5000, method: 'CASH', receivedAt: at('2026-11-30') },
      { amountMinor: 9000, method: 'CASH', receivedAt: at('2026-08-01') },
    ], months, d => {
      const date = new Date(d);
      return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    });
    expect(rows.map(r => r.totalMinor)).toEqual([0, 15000, 0]);
    expect(rows[1].count).toBe(2);
  });
});
