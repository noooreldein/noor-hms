/**
 * A lab bill: the quote is the total, the split adds up, and money in is recorded.
 *
 * These are the rules a receptionist depends on at the end of a shift, so they are tested against
 * a real database rather than a mock: the invoice is created inside the order's transaction, the
 * shares are refused when they do not add up, an overpayment is refused rather than parked, and the
 * bill closes exactly when its payments equal what the patient owes.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOrder } from '../lab/orders';
import { recordPayment, setShares, voidInvoice, invoiceDetail, openInvoices, shiftTotals, applyDiscount, receiptFor } from '../lab/billing';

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
const uniq = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
let clinicId = '';
let patientId = '';
let testId = '';

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    await prisma.labInvoice.count();
  } catch {
    return;
  }
  ready = true;
  clinicId = (await prisma.clinic.create({ data: { name: `معمل الفواتير ${uniq}`, homeCollectionFeeMinor: 5000 } })).id;
  patientId = (await prisma.patient.create({
    data: { clinicId, name: 'مريض الفواتير', phone: '01000000041', gender: 'ذكر', birthDate: new Date('1979-03-03') },
  })).id;
  testId = (await prisma.labTest.create({
    data: {
      clinicId, code: `BILL-${uniq}`, nameAr: 'تحليل للفاتورة', nameEn: 'Billing test',
      section: 'CHEMISTRY', specimenType: 'BLOOD', container: 'SERUM', priceMinor: 6000, unit: 'mg/dL',
    },
  })).id;
});

afterAll(async () => {
  await prisma?.$disconnect();
});

describe('a lab invoice', () => {
  itDb('is opened with the order, for the total the desk quoted', async () => {
    const order = await createOrder(clinicId, { patientId, testIds: [testId], homeCollection: true, homeAddress: 'شارع التحرير' });
    const invoice = await prisma!.labInvoice.findUnique({ where: { orderId: order.id } });
    expect(invoice).not.toBeNull();
    expect(invoice!.totalMinor).toBe(order.totalMinor); // 6000 test + 5000 visit
    expect(invoice!.totalMinor).toBe(11000);
    expect(invoice!.patientShareMinor).toBe(11000); // until someone says otherwise the patient owes it
    expect(invoice!.status).toBe('OPEN');
    // one bill per order: a second one is refused by the unique index, not by a screen
    await expect(prisma!.labInvoice.create({
      data: {
        clinicId, orderId: order.id, patientId, number: `DUP-${uniq}`,
        totalMinor: 1, patientShareMinor: 1,
      },
    })).rejects.toThrow();
  });

  itDb('refuses a split that does not add up to the total', async () => {
    const order = await createOrder(clinicId, { patientId, testIds: [testId] });
    const invoice = await prisma!.labInvoice.findUnique({ where: { orderId: order.id } });
    await expect(setShares(clinicId, invoice!.id, { patientShareMinor: 1000, payerShareMinor: 1000 })).rejects.toThrow();
    const fixed = await setShares(clinicId, invoice!.id, {
      patientShareMinor: 2000, payerShareMinor: 4000, payerName: 'شركة الدلتا',
    });
    expect(fixed.patientShareMinor + fixed.payerShareMinor).toBe(fixed.totalMinor);
    expect(fixed.payerName).toBe('شركة الدلتا');
  });

  itDb('refuses an overpayment, and closes exactly when the patient share is paid', async () => {
    const order = await createOrder(clinicId, { patientId, testIds: [testId] });
    const invoice = (await prisma!.labInvoice.findUnique({ where: { orderId: order.id } }))!;

    // the patient's share is what this window collects
    await setShares(clinicId, invoice.id, { patientShareMinor: 4000, payerShareMinor: 2000, payerName: 'شركة الدلتا' });

    await expect(recordPayment(clinicId, invoice.id, { amountMinor: 5000 })).rejects.toThrow();

    const first = await recordPayment(clinicId, invoice.id, { amountMinor: 1500, method: 'CASH' });
    expect(first.balanceMinor).toBe(2500);
    let detail = await invoiceDetail(clinicId, invoice.id);
    expect(detail!.status).toBe('OPEN');
    expect(detail!.payments).toHaveLength(1);
    expect(detail!.payments[0].receiptNo).toMatch(/^RCP-/);

    // the split cannot move once money has come in against it
    await expect(setShares(clinicId, invoice.id, { patientShareMinor: 6000, payerShareMinor: 0 })).rejects.toThrow();

    const second = await recordPayment(clinicId, invoice.id, { amountMinor: 2500, method: 'CARD' });
    expect(second.balanceMinor).toBe(0);
    detail = await invoiceDetail(clinicId, invoice.id);
    expect(detail!.status).toBe('PAID');
    expect(detail!.settledAt).not.toBeNull();

    // a paid bill is not voidable, and neither is one with money against it
    await expect(voidInvoice(clinicId, invoice.id, 'غلط')).rejects.toThrow();
  });

  itDb('takes a discount with a reason and a person, and keeps the split adding up', async () => {
    const order = await createOrder(clinicId, { patientId, testIds: [testId] }); // 6000
    const invoice = (await prisma!.labInvoice.findUnique({ where: { orderId: order.id } }))!;
    await setShares(clinicId, invoice.id, { patientShareMinor: 4000, payerShareMinor: 2000, payerName: 'شركة الدلتا' });

    // a discount with no reason is refused: a number nobody can explain is a number nobody trusts
    await expect(applyDiscount(clinicId, invoice.id, { amountMinor: 1500 })).rejects.toThrow();

    const discounted = await applyDiscount(clinicId, invoice.id, {
      amountMinor: 1500, reason: 'إحالة من د. كريم', byId: 'manager-1', byName: 'manager@nilelab.eg',
    });
    expect(discounted.subtotalMinor).toBe(6000);
    expect(discounted.discountMinor).toBe(1500);
    expect(discounted.totalMinor).toBe(4500);
    // the payer keeps its share of the bill and the patient takes the difference
    expect(discounted.payerShareMinor).toBe(1500);
    expect(discounted.patientShareMinor).toBe(3000);
    expect(discounted.patientShareMinor + discounted.payerShareMinor).toBe(discounted.totalMinor);

    // and the discount freezes once money is in
    await recordPayment(clinicId, invoice.id, { amountMinor: 1000 });
    await expect(applyDiscount(clinicId, invoice.id, { amountMinor: 500, reason: 'تخفيض تاني' })).rejects.toThrow();
  });

  itDb('hands the patient a receipt that names no test and no value', async () => {
    const order = await createOrder(clinicId, { patientId, testIds: [testId] });
    const invoice = (await prisma!.labInvoice.findUnique({ where: { orderId: order.id } }))!;
    const paid = await recordPayment(clinicId, invoice.id, { amountMinor: 2000, method: 'CASH', receivedByName: 'desk@nilelab.eg' });

    const receipt = await receiptFor(clinicId, paid.payment.id);
    expect(receipt).not.toBeNull();
    expect(receipt!.receiptNo).toBe(paid.payment.receiptNo);
    expect(receipt!.amountMinor).toBe(2000);
    expect(receipt!.balanceMinor).toBe(invoice.totalMinor - 2000);
    expect(receipt!.patient.name).toBe('مريض الفواتير');
    expect(receipt!.invoice.items).toBe(1);
    // nothing clinical travels on it
    expect(JSON.stringify(receipt)).not.toContain('تحليل للفاتورة');
    expect(JSON.stringify(receipt)).not.toContain('mg/dL');
  });

  itDb('lists what is still owed and totals the shift by method', async () => {
    const open = await openInvoices(clinicId);
    expect(open.every(i => i.balanceMinor > 0)).toBe(true);
    expect(open.length).toBeGreaterThan(0);

    const shift = await shiftTotals(clinicId, new Date(Date.now() - 3600_000), new Date(Date.now() + 3600_000));
    expect(shift.receipts).toBeGreaterThanOrEqual(2);
    const cash = shift.byMethod.find(m => m.method === 'CASH')!;
    expect(cash.totalMinor).toBeGreaterThanOrEqual(1500);
    expect(shift.totalMinor).toBe(shift.byMethod.reduce((sum, m) => sum + m.totalMinor, 0));
    expect(shift.outstandingMinor).toBeGreaterThan(0);
  });
});
