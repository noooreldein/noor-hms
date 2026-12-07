import { describe, expect, it } from 'vitest';
import { formatInvoiceNumber, nextInvoiceNumber } from '../invoice-number';

/** In-memory stand-in for the Prisma counter table. */
function fakeStore(seed: Record<string, number> = {}) {
  const counters = new Map(Object.entries(seed));
  const store = {
    invoiceCounter: {
      async upsert(args: any) {
        const current = counters.get(args.where.clinicId);
        if (current === undefined) {
          if (args.create.clinicId in (store as any).__created) throw Object.assign(new Error('unique'), { code: 'P2002' });
          counters.set(args.create.clinicId, args.create.lastNumber);
          return { lastNumber: args.create.lastNumber };
        }
        const next = current + args.update.lastNumber.increment;
        counters.set(args.where.clinicId, next);
        return { lastNumber: next };
      },
    },
    __created: {} as Record<string, boolean>,
  };
  return { store, counters };
}

describe('invoice numbering', () => {
  it('formats a padded per-year number', () => {
    expect(formatInvoiceNumber(2026, 7)).toBe('INV-2026-0007');
    expect(formatInvoiceNumber(2026, 12345)).toBe('INV-2026-12345');
  });

  it('issues 1, 2, 3 for consecutive invoices', async () => {
    const { store } = fakeStore();
    const numbers = [
      await nextInvoiceNumber(store as any, 'clinic-a', 2026),
      await nextInvoiceNumber(store as any, 'clinic-a', 2026),
      await nextInvoiceNumber(store as any, 'clinic-a', 2026),
    ];
    expect(numbers).toEqual(['INV-2026-0001', 'INV-2026-0002', 'INV-2026-0003']);
  });

  it('does not reuse a number after a delete (counter only moves forward)', async () => {
    const { store, counters } = fakeStore({ 'clinic-a': 2 });
    // invoice #2 was deleted from the table; the counter still says 2
    expect(await nextInvoiceNumber(store as any, 'clinic-a', 2026)).toBe('INV-2026-0003');
    expect(counters.get('clinic-a')).toBe(3);
  });

  it('keeps clinics independent', async () => {
    const { store } = fakeStore({ 'clinic-a': 5 });
    expect(await nextInvoiceNumber(store as any, 'clinic-a', 2026)).toBe('INV-2026-0006');
    expect(await nextInvoiceNumber(store as any, 'clinic-b', 2026)).toBe('INV-2026-0001');
  });
});
