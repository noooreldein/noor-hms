/**
 * The money audit: do the cached figures agree with the rows they cache?
 *
 * Every balance the clinic shows is arithmetic over four stored columns — `totalMinor`,
 * `paidMinor`, `payerPaidMinor`, `status` — each a cache of rows underneath. This asks the four
 * questions that catch a cache that has drifted, and it asks them by calling the product's own
 * functions rather than by re-implementing the rules:
 *
 *   invoiceTotals()          the app's arithmetic for lines, discount and tax
 *   statusOf()               the app's rule for «paid»
 *   outstandingOf()          the app's rule for «what is left»
 *   allocateAcrossInvoices() the app's rule for how a payer's money lands on its invoices
 *
 * That last one is the point. The first version of this audit replayed the allocator in the
 * script, which is a check that passes for as long as the copy happens to match the real rule and
 * lies in the reassuring direction the day it changes. The proof that this version is not a copy:
 * change the allocator in src/lib/payers.ts and this test's payer count moves with it.
 *
 * It has teeth only where there is data, so CI runs it twice: with the unit tests (empty database,
 * four zeros, honest) and again after the demo seed, where it has 75 invoices to look at.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { statusOf, outstandingOf } from '../invoice-status';
import { invoiceTotals } from '../money-units';
import { allocateAcrossInvoices } from '../payers';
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

beforeAll(async () => {
  if (!prisma) return;
  try { await prisma.$queryRaw`SELECT 1`; ready = true; } catch { ready = false; }
});
afterAll(async () => { await prisma?.$disconnect(); });

describe('money audit', () => {
  it('every cached figure agrees with the rows it caches', async () => {
    if (!ready) return;
    const invoices = await prisma!.invoice.findMany({
      where: { deletedAt: null },
      select: {
        id: true, number: true, clinicId: true, payerId: true, issuedAt: true,
        subtotalMinor: true, discountMinor: true, discountBp: true, taxMinor: true, taxBp: true,
        totalMinor: true, paidMinor: true, payerPaidMinor: true, payerShareMinor: true, status: true,
        lines: { select: { unitMinor: true, qty: true, lineTotalMinor: true } },
        payments: { where: { voidedAt: null }, select: { amountMinor: true } },
      },
    });

    const bad = { total: [] as string[], status: [] as string[], paid: [] as string[], payer: [] as string[] };

    for (const i of invoices) {
      // the app's own arithmetic, fed the invoice's stored rules
      const computed = invoiceTotals(
        i.lines.map(l => ({ unitMinor: l.unitMinor, qty: l.qty })),
        { discountMinor: i.discountMinor, taxBp: i.taxBp },
      );
      if (computed.totalMinor !== i.totalMinor || computed.subtotalMinor !== i.subtotalMinor) {
        bad.total.push(`${i.number}: stored ${i.totalMinor}, computed ${computed.totalMinor}`);
      }
      const impliedStatus = statusOf({ totalMinor: i.totalMinor, paidMinor: i.paidMinor, payerPaidMinor: i.payerPaidMinor });
      if (impliedStatus !== i.status) bad.status.push(`${i.number}: stored ${i.status}, implied ${impliedStatus}`);

      const fromRows = i.payments.reduce((s, p) => s + p.amountMinor, 0);
      if (fromRows !== i.paidMinor) bad.paid.push(`${i.number}: cache ${i.paidMinor}, rows ${fromRows}`);
      if (outstandingOf(i) < 0) bad.paid.push(`${i.number}: negative outstanding`);
    }

    // the payer side, through the real allocator
    const keys = [...new Set(invoices.filter(i => i.payerId).map(i => `${i.clinicId}:${i.payerId}`))];
    for (const key of keys) {
      const [clinicId, payerId] = key.split(':');
      const transfers = await prisma!.payerPayment.findMany({ where: { clinicId, payerId }, select: { amountMinor: true } });
      const total = transfers.reduce((s, t) => s + t.amountMinor, 0);
      const ordered = invoices
        .filter(i => i.clinicId === clinicId && i.payerId === payerId)
        .sort((a, b) => (a.issuedAt.getTime() - b.issuedAt.getTime()) || a.number.localeCompare(b.number));
      for (const a of allocateAcrossInvoices(total, ordered)) {
        const invoice = ordered.find(i => i.id === a.id)!;
        if (a.settledMinor !== (invoice.payerPaidMinor ?? 0)) {
          bad.payer.push(`${invoice.number}: stored ${invoice.payerPaidMinor ?? 0}, rule ${a.settledMinor}`);
        }
      }
    }

    const counts = Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, v.length]));
    console.log(`money audit over ${invoices.length} invoices: total ${counts.total}, status ${counts.status}, paid ${counts.paid}, payer ${counts.payer}`);
    for (const rows of Object.values(bad)) for (const r of rows.slice(0, 10)) console.log('  ' + r);

    expect(bad).toEqual({ total: [], status: [], paid: [], payer: [] });
  });
});
