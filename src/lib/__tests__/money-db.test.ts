/**
 * Money that can silently be wrong: the invoice number, the balance after a
 * partial payment, and the totals a report is computed from. All three live in
 * the database (counters, row locks, check constraints), so this test needs a
 * real one. It skips itself when no DATABASE_URL is reachable or the
 * migrations have not been applied, the same way the overlap test does.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { nextInvoiceNumber, nextReceiptNumber } from '../invoice-number';
import { invoiceTotals } from '../money-units';
import { PaymentError, recordPayment, voidPayment } from '../payments/record';
import { summarizePayments } from '../reports';

function databaseUrl(): string | null {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const line = readFileSync(resolve(process.cwd(), '.env'), 'utf8')
      .split('\n')
      .find(l => l.trim().startsWith('DATABASE_URL='));
    return line ? line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '') : null;
  } catch {
    return null;
  }
}

const url = databaseUrl();
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : null;
let ready = false;
let clinicId = '';
let patientId = '';
let doctorId = '';

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

/** An invoice created the way the API creates one: counter + lines, one transaction. */
async function createInvoice(totalMinor: number, discountMinor = 0, taxMinor = 0) {
  return prisma!.$transaction(async tx => {
    const number = await nextInvoiceNumber(tx, clinicId, 2026);
    return tx.invoice.create({
      data: {
        clinicId, patientId, doctorId, number,
        subtotalMinor: totalMinor + discountMinor - taxMinor,
        discountMinor, taxMinor, totalMinor,
        lines: {
          create: [{
            description: 'كشف', qty: 1,
            unitMinor: totalMinor + discountMinor - taxMinor,
            lineTotalMinor: totalMinor + discountMinor - taxMinor, position: 0,
          }],
        },
      },
    });
  });
}

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    const rows = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM information_schema.tables WHERE table_name = 'Payment'`;
    if (Number(rows[0]?.n ?? 0) === 0) return; // migrations not applied here

    const clinic = await prisma.clinic.create({ data: { name: `money-test-${Date.now()}` } });
    clinicId = clinic.id;
    const patient = await prisma.patient.create({
      data: { clinicId, name: 'مريض اختبار', phone: '01000000000' },
    });
    patientId = patient.id;
    const doctor = await prisma.doctor.create({
      data: { clinicId, name: 'د. اختبار', specialty: 'باطنة', feeMinor: 30000 },
    });
    doctorId = doctor.id;
    ready = true;
  } catch {
    ready = false;
  }
});

afterAll(async () => {
  if (!prisma || !ready) return;
  await prisma.clinic.delete({ where: { id: clinicId } }).catch(() => {});
  await prisma.$disconnect();
});

describe('invoice numbering under concurrent creates', () => {
  itDb('gives every concurrent invoice its own number, with no gaps', async () => {
    const created = await Promise.all(
      Array.from({ length: 12 }, (_, i) => createInvoice(10000 + i)),
    );
    const numbers = created.map(i => i.number).sort();
    expect(new Set(numbers).size).toBe(12);
    const sequences = numbers.map(n => Number(n.split('-')[2]));
    // 1..12 with nothing skipped and nothing repeated
    expect(sequences).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  itDb('does not reuse a number after the invoice is deleted', async () => {
    const invoice = await createInvoice(5000);
    await prisma!.invoice.update({ where: { id: invoice.id }, data: { deletedAt: new Date() } });
    const next = await createInvoice(5000);
    expect(Number(next.number.split('-')[2])).toBe(Number(invoice.number.split('-')[2]) + 1);
  });
});

describe('receipt numbering', () => {
  itDb('is sequential and never shared inside a clinic', async () => {
    const numbers = await prisma!.$transaction(async tx => [
      await nextReceiptNumber(tx, clinicId, 2026),
      await nextReceiptNumber(tx, clinicId, 2026),
    ]);
    expect(numbers[0]).toMatch(/^RCP-2026-\d{4}$/);
    expect(Number(numbers[1].split('-')[2])).toBe(Number(numbers[0].split('-')[2]) + 1);
  });
});

describe('partial payments', () => {
  itDb('moves UNPAID -> PARTIAL -> PAID and keeps the balance exact', async () => {
    const totals = invoiceTotals([{ unitMinor: 30000, qty: 1 }, { unitMinor: 7800, qty: 2 }], { taxBp: 1400 });
    const invoice = await createInvoice(totals.totalMinor, totals.discountMinor, totals.taxMinor);

    const first = await recordPayment({
      clinicId, invoiceId: invoice.id, amountMinor: 20000, method: 'CASH', tenderedMinor: 50000,
    });
    expect(first.invoice.status).toBe('PARTIAL');
    expect(first.invoice.paidMinor).toBe(20000);
    expect(first.payment.changeMinor).toBe(30000);

    const rest = totals.totalMinor - 20000;
    const second = await recordPayment({ clinicId, invoiceId: invoice.id, amountMinor: rest, method: 'CARD' });
    expect(second.invoice.status).toBe('PAID');
    expect(second.invoice.paidMinor).toBe(totals.totalMinor);
    expect(second.payment.receiptNumber).not.toBe(first.payment.receiptNumber);

    await expect(
      recordPayment({ clinicId, invoiceId: invoice.id, amountMinor: 100, method: 'CASH' }),
    ).rejects.toBeInstanceOf(PaymentError);
  });

  itDb('refuses to take more than the invoice still owes', async () => {
    const invoice = await createInvoice(10000);
    await expect(
      recordPayment({ clinicId, invoiceId: invoice.id, amountMinor: 10001, method: 'CASH' }),
    ).rejects.toThrow(/المتبقي/);
  });

  itDb('refuses a cash payment whose tendered amount is below the amount', async () => {
    const invoice = await createInvoice(10000);
    await expect(
      recordPayment({ clinicId, invoiceId: invoice.id, amountMinor: 10000, method: 'CASH', tenderedMinor: 5000 }),
    ).rejects.toBeInstanceOf(PaymentError);
  });

  itDb('a voided payment leaves every balance and report', async () => {
    const invoice = await createInvoice(50000);
    const first = await recordPayment({ clinicId, invoiceId: invoice.id, amountMinor: 30000, method: 'CASH' });
    await recordPayment({ clinicId, invoiceId: invoice.id, amountMinor: 20000, method: 'CASH' });

    const afterVoid = await voidPayment({
      clinicId, paymentId: first.payment.id, voidedById: null, reason: 'اختبار',
    });
    expect(afterVoid.invoice.paidMinor).toBe(20000);
    expect(afterVoid.invoice.status).toBe('PARTIAL');

    const live = await prisma!.payment.findMany({ where: { invoiceId: invoice.id, voidedAt: null } });
    expect(summarizePayments(live).totalMinor).toBe(20000);

    await expect(
      voidPayment({ clinicId, paymentId: first.payment.id }),
    ).rejects.toThrow(/ملغية/);
  });

  itDb('never lets a payment from another clinic touch this invoice', async () => {
    const invoice = await createInvoice(10000);
    await expect(
      recordPayment({ clinicId: 'clinic-that-does-not-own-it', invoiceId: invoice.id, amountMinor: 1000, method: 'CASH' }),
    ).rejects.toBeInstanceOf(PaymentError);
  });
});

describe('the database refuses impossible money', () => {
  itDb('rejects a cached paid amount above the total', async () => {
    const invoice = await createInvoice(10000);
    await expect(
      prisma!.invoice.update({ where: { id: invoice.id }, data: { paidMinor: 10001 } }),
    ).rejects.toThrow();
  });

  itDb('rejects a total that is not its own parts', async () => {
    const invoice = await createInvoice(10000);
    await expect(
      prisma!.invoice.update({ where: { id: invoice.id }, data: { totalMinor: 9000 } }),
    ).rejects.toThrow();
  });
});
