/**
 * A credit note takes back money the doctor's share was computed on, and the statement has to
 * show both halves: what the rule paid, and what the note took back. The test that matters is
 * the arithmetic — the category lines minus the credit lines equal the total — on an invoice
 * that was only partly credited, because that is the case where a breakdown can silently fail
 * to add up.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPayout, doctorShareSummary } from '../doctor-share';
import { issueCreditNote } from '../credit-notes';
import './db-gate';

function databaseUrl(): string | null {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const line = readFileSync(resolve(process.cwd(), '.env'), 'utf8')
      .split('\n').find(l => l.trim().startsWith('DATABASE_URL='));
    return line ? line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '') : null;
  } catch { return null; }
}

const url = databaseUrl();
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : null;
let ready = false;
let clinicId = '', patientId = '', doctorId = '';

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => { if (!ready) return ctx.skip(); await fn(); });

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    const rows = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM information_schema.tables WHERE table_name = 'CreditNote'`;
    if (Number(rows[0]?.n ?? 0) === 0) return;
    const clinic = await prisma.clinic.create({ data: { name: `share-credit-test-${Date.now()}` } });
    clinicId = clinic.id;
    const patient = await prisma.patient.create({ data: { clinicId, name: 'مريض اختبار', phone: '01000000002' } });
    patientId = patient.id;
    const doctor = await prisma.doctor.create({
      data: { clinicId, name: 'د. اختبار', specialty: 'باطنة', feeMinor: 30000, shareBp: 3000, visitFeeMinor: 0 },
    });
    doctorId = doctor.id;
    ready = true;
  } catch { ready = false; }
});

afterAll(async () => {
  if (!prisma || !ready) return;
  await prisma.clinic.delete({ where: { id: clinicId } }).catch(() => {});
  await prisma.$disconnect();
});

describe('a credit note on the doctor statement', () => {
  itDb('takes its share back as its own line, and the lines still add up to the total', async () => {
    const from = new Date('2026-01-01T00:00:00Z');
    const to = new Date('2026-02-01T00:00:00Z');

    const invoice = await prisma!.invoice.create({
      data: {
        clinicId, patientId, doctorId, number: `INV-SH-${Date.now()}`,
        subtotalMinor: 30000, totalMinor: 30000, paidMinor: 30000, status: 'PAID',
        visitCancelledAt: new Date(),
        issuedAt: new Date('2026-01-05T10:00:00Z'),
        lines: { create: [{ description: 'كشف', qty: 1, unitMinor: 30000, lineTotalMinor: 30000, position: 0 }] },
      },
    });
    await prisma!.payment.create({
      data: {
        clinicId, invoiceId: invoice.id, patientId, doctorId, receiptNumber: `RCP-SH-${Date.now()}`,
        method: 'CASH', amountMinor: 30000, receivedAt: new Date('2026-01-05T10:30:00Z'),
      },
    });

    // a partial note: 100.00 of the 300.00 collected
    await issueCreditNote({
      clinicId, invoiceId: invoice.id, amountMinor: 10000, reason: 'CANCELLED_VISIT',
    });

    const summary = await doctorShareSummary({ clinicId, doctorId, from, to });

    // collected 300.00, share 30% = 90.00; the note reversed 100.00 and took 30.00 of the share
    expect(summary.grossBaseMinor).toBe(30000);
    expect(summary.creditedMinor).toBe(10000);
    expect(summary.baseMinor).toBe(20000);
    expect(summary.creditLines).toHaveLength(1);
    expect(summary.creditLines[0].amountMinor).toBe(10000);
    expect(summary.creditLines[0].shareMinor).toBe(3000);
    expect(summary.creditLines[0].invoiceNumber).toBe(invoice.number);

    const fromBreakdown = summary.breakdown.reduce((sum, r) => sum + r.shareMinor, 0);
    const fromCredits = summary.creditLines.reduce((sum, l) => sum + l.shareMinor, 0);
    expect(fromBreakdown).toBe(9000);
    expect(summary.shareMinor).toBe(6000);
    // the arithmetic the reader does on the screen: lines minus credits equals the total
    expect(fromBreakdown - fromCredits).toBe(summary.shareMinor);
    expect(summary.totalMinor).toBe(summary.shareMinor + summary.adjustmentsMinor);
    // no payout was raised yet, so nothing claims the period changed after one
    expect(summary.changedAfterPayout).toBeNull();
  });

  itDb('says the period moved when a note lands after the statement was raised', async () => {
    const from = new Date('2026-03-01T00:00:00Z');
    const to = new Date('2026-04-01T00:00:00Z');

    const invoice = await prisma!.invoice.create({
      data: {
        clinicId, patientId, doctorId, number: `INV-SH2-${Date.now()}`,
        subtotalMinor: 30000, totalMinor: 30000, paidMinor: 30000, status: 'PAID',
        visitCancelledAt: new Date(),
        issuedAt: new Date('2026-03-05T10:00:00Z'),
        lines: { create: [{ description: 'كشف', qty: 1, unitMinor: 30000, lineTotalMinor: 30000, position: 0 }] },
      },
    });
    await prisma!.payment.create({
      data: {
        clinicId, invoiceId: invoice.id, patientId, doctorId, receiptNumber: `RCP-SH2-${Date.now()}`,
        method: 'CASH', amountMinor: 30000, receivedAt: new Date('2026-03-05T10:30:00Z'),
      },
    });

    // the statement is raised first: at this point the period owes 90.00 and nothing is flagged
    const payout = await createPayout({
      clinicId, doctorId, periodStart: from, periodEnd: to, userId: 'test-user',
    });
    const before = await doctorShareSummary({ clinicId, doctorId, from, to });
    expect(before.shareMinor).toBe(9000);
    expect(before.changedAfterPayout).toBeNull();

    // then the note lands, dated after the payout was created
    await issueCreditNote({ clinicId, invoiceId: invoice.id, amountMinor: 10000, reason: 'CANCELLED_VISIT' });
    const after = await doctorShareSummary({ clinicId, doctorId, from, to });
    expect(after.shareMinor).toBe(6000);
    expect(after.changedAfterPayout).not.toBeNull();
    expect(after.changedAfterPayout!.payoutId).toBe(payout.id);
    expect(after.changedAfterPayout!.shareMinor).toBe(3000);
    expect(after.changedAfterPayout!.creditedMinor).toBe(10000);

    // the payout row itself is a snapshot and did not move
    const stillThere = await prisma!.doctorPayout.findUniqueOrThrow({ where: { id: payout.id } });
    expect(stillThere.shareMinor).toBe(9000);
  });
});
