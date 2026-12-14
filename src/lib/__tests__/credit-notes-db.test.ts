/**
 * The three refusals that make a credit note safe, and the record it leaves when it is issued.
 *
 * These live in the database because the rules are about rows: a note reverses money that was
 * actually received on an invoice whose visit was cancelled, and the invoice's credited sum
 * has to move with it in one transaction.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CreditNoteError, issueCreditNote } from '../credit-notes';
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

async function makeInvoice(opts: { cancelled: boolean; paidMinor: number; totalMinor?: number; number?: string }) {
  return prisma!.invoice.create({
    data: {
      clinicId, patientId, doctorId,
      number: opts.number ?? `INV-T-${Math.random().toString(36).slice(2, 8)}`,
      totalMinor: opts.totalMinor ?? 30000,
      subtotalMinor: opts.totalMinor ?? 30000,
      paidMinor: opts.paidMinor,
      status: opts.paidMinor > 0 ? 'PARTIAL' : 'UNPAID',
      visitCancelledAt: opts.cancelled ? new Date() : null,
    },
  });
}

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    const rows = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM information_schema.tables WHERE table_name = 'CreditNote'`;
    if (Number(rows[0]?.n ?? 0) === 0) return;
    const clinic = await prisma.clinic.create({ data: { name: `credit-notes-test-${Date.now()}` } });
    clinicId = clinic.id;
    const patient = await prisma.patient.create({ data: { clinicId, name: 'مريض اختبار', phone: '01000000001' } });
    patientId = patient.id;
    const doctor = await prisma.doctor.create({ data: { clinicId, name: 'د. اختبار', specialty: 'باطنة', feeMinor: 30000 } });
    doctorId = doctor.id;
    ready = true;
  } catch { ready = false; }
});

afterAll(async () => {
  if (!prisma || !ready) return;
  await prisma.clinic.delete({ where: { id: clinicId } }).catch(() => {});
  await prisma.$disconnect();
});

describe('credit note rules', () => {
  itDb('refuses a note on an invoice whose visit happened', async () => {
    const inv = await makeInvoice({ cancelled: false, paidMinor: 30000 });
    await expect(issueCreditNote({ clinicId, invoiceId: inv.id, amountMinor: 10000, reason: 'CANCELLED_VISIT' }))
      .rejects.toMatchObject({ status: 409 });
  });

  itDb('refuses a note when nothing was received', async () => {
    const inv = await makeInvoice({ cancelled: true, paidMinor: 0 });
    await expect(issueCreditNote({ clinicId, invoiceId: inv.id, amountMinor: 10000, reason: 'CANCELLED_VISIT' }))
      .rejects.toMatchObject({ status: 409 });
  });

  itDb('refuses more than was received and not yet credited', async () => {
    const inv = await makeInvoice({ cancelled: true, paidMinor: 15000 });
    await expect(issueCreditNote({ clinicId, invoiceId: inv.id, amountMinor: 20000, reason: 'CANCELLED_VISIT' }))
      .rejects.toMatchObject({ status: 409 });
  });

  itDb('requires a sentence when the reason is «other»', async () => {
    const inv = await makeInvoice({ cancelled: true, paidMinor: 15000 });
    await expect(issueCreditNote({ clinicId, invoiceId: inv.id, amountMinor: 5000, reason: 'OTHER' }))
      .rejects.toMatchObject({ status: 400 });
  });

  itDb('issues a note, credits the invoice, and resolves it when the money is fully reversed', async () => {
    const inv = await makeInvoice({ cancelled: true, paidMinor: 30000 });
    const { note } = await issueCreditNote({
      clinicId, invoiceId: inv.id, amountMinor: 30000, reason: 'CANCELLED_VISIT',
    });
    expect(note.number).toMatch(/^CN-\d{4}-\d{4}$/);
    expect(note.totalMinor).toBe(30000);

    const after = await prisma!.invoice.findUniqueOrThrow({ where: { id: inv.id } });
    expect(after.creditedMinor).toBe(30000);
    expect(after.resolutionKind).toBe('CREDIT_NOTE');
    expect(after.resolvedAt).not.toBeNull();
  });

  itDb('a partial note leaves the invoice owed, and the rest can be credited', async () => {
    const inv = await makeInvoice({ cancelled: true, paidMinor: 30000 });
    await issueCreditNote({ clinicId, invoiceId: inv.id, amountMinor: 10000, reason: 'WRONG_AMOUNT' });
    let after = await prisma!.invoice.findUniqueOrThrow({ where: { id: inv.id } });
    expect(after.creditedMinor).toBe(10000);
    expect(after.resolutionKind).toBeNull();

    await expect(issueCreditNote({ clinicId, invoiceId: inv.id, amountMinor: 25000, reason: 'WRONG_AMOUNT' }))
      .rejects.toMatchObject({ status: 409 });

    await issueCreditNote({ clinicId, invoiceId: inv.id, amountMinor: 20000, reason: 'WRONG_AMOUNT' });
    after = await prisma!.invoice.findUniqueOrThrow({ where: { id: inv.id } });
    expect(after.creditedMinor).toBe(30000);
    expect(after.resolutionKind).toBe('CREDIT_NOTE');
  });

  itDb('the unique index refuses two notes with the same number', async () => {
    const inv = await makeInvoice({ cancelled: true, paidMinor: 30000 });
    const data = {
      clinicId, invoiceId: inv.id, patientId, number: 'CN-DUP-0001',
      reason: 'CANCELLED_VISIT' as const, amountMinor: 100, totalMinor: 100,
    };
    await prisma!.creditNote.create({ data });
    await expect(prisma!.creditNote.create({ data })).rejects.toMatchObject({ code: 'P2002' });
  });
});
