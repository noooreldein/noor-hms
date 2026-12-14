#!/usr/bin/env node
/**
 * Does the money on the screens agree with the rows underneath it?
 *
 * Every balance the clinic shows is arithmetic over stored columns: `totalMinor`, `paidMinor`,
 * `payerPaidMinor`, `status`. Those columns are caches, written by the code paths that change the
 * rows. A cache is a promise that the writer ran, and this prints the four ways that promise can
 * be broken:
 *
 *   1. total      the invoice total does not equal its own lines, less discount, plus tax
 *   2. status     the stored status does not match what total/paid/payer-paid imply
 *   3. paid       the cached paid amount does not equal the payments that are not voided
 *   4. payer      the cached payer amount does not equal what the transfers would allocate
 *
 * Checks 1 to 3 are a direct comparison against rows. Check 4 replays the allocator in
 * src/lib/payers.ts (oldest invoice first, capped by each invoice's payer share, capped by the
 * payer's transfers) — it is a copy, so if that rule changes this must change with it, and the
 * day the two disagree this check is the one that lies. It is still worth having: without it the
 * payer column is the only money in the product with nothing looking at it.
 *
 *   DATABASE_URL=postgresql://… node scripts/audit-money.mjs
 *
 * Exits 1 when anything disagrees, so it can run in CI the day the demo is seeded there. On a
 * fresh migrated database with no invoices it prints four zeros, which is the honest answer.
 */
import { PrismaClient } from '@prisma/client';

// The status rule, mirrored from src/lib/invoice-status.ts: a script that runs under plain node
// cannot import TypeScript, so the three-line rule is written out here. src/lib/__tests__/
// invoice-status.test.ts is what keeps the real one honest; this copy is checked against it by
// the audit itself, because a status that disagrees with total/paid/payer-paid is exactly what
// check 2 reports.
const statusOf = ({ totalMinor, paidMinor, payerPaidMinor }) => {
  const covered = paidMinor + (payerPaidMinor ?? 0);
  return covered <= 0 ? 'UNPAID' : covered >= totalMinor ? 'PAID' : 'PARTIAL';
};

const prisma = new PrismaClient();
const money = (minor) => (minor / 100).toFixed(2);

async function main() {
  const invoices = await prisma.invoice.findMany({
    where: { deletedAt: null },
    select: {
      id: true, number: true, clinicId: true, payerId: true,
      subtotalMinor: true, discountMinor: true, taxMinor: true, totalMinor: true,
      paidMinor: true, payerPaidMinor: true, payerShareMinor: true, status: true,
      issuedAt: true,
      lines: { select: { unitMinor: true, qty: true, lineTotalMinor: true } },
      payments: { where: { voidedAt: null }, select: { amountMinor: true } },
    },
  });

  const transfers = await prisma.payerPayment.groupBy({
    by: ['clinicId', 'payerId'], _sum: { amountMinor: true },
  });
  const transferOf = new Map(transfers.map(t => [`${t.clinicId}:${t.payerId}`, t._sum.amountMinor ?? 0]));

  const bad = { total: [], status: [], paid: [], payer: [] };

  for (const i of invoices) {
    const linesMinor = i.lines.reduce((s, l) => s + l.lineTotalMinor, 0);
    const impliedTotal = linesMinor - i.discountMinor + i.taxMinor;
    if (impliedTotal !== i.totalMinor || linesMinor !== i.subtotalMinor) {
      bad.total.push({ number: i.number, stored: i.totalMinor, lines: linesMinor, implied: impliedTotal });
    }

    const impliedStatus = statusOf(i);
    if (impliedStatus !== i.status) {
      bad.status.push({ number: i.number, stored: i.status, implied: impliedStatus });
    }

    const fromRows = i.payments.reduce((s, p) => s + p.amountMinor, 0);
    if (fromRows !== i.paidMinor) {
      bad.paid.push({ number: i.number, stored: i.paidMinor, rows: fromRows, gap: i.paidMinor - fromRows });
    }
  }

  // replay the allocator, per payer, oldest invoice first
  const byPayer = new Map();
  for (const i of invoices) {
    if (!i.payerId) continue;
    const key = `${i.clinicId}:${i.payerId}`;
    if (!byPayer.has(key)) byPayer.set(key, []);
    byPayer.get(key).push(i);
  }
  for (const [key, list] of byPayer) {
    let left = transferOf.get(key) ?? 0;
    const ordered = [...list].sort((a, b) => (a.issuedAt - b.issuedAt) || a.number.localeCompare(b.number));
    for (const i of ordered) {
      const settled = Math.max(0, Math.min(i.payerShareMinor, left));
      left -= settled;
      if (settled !== (i.payerPaidMinor ?? 0)) {
        bad.payer.push({ number: i.number, stored: i.payerPaidMinor ?? 0, implied: settled });
      }
    }
  }

  const counts = Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, v.length]));
  console.log(`money audit over ${invoices.length} invoices: ` +
    `total ${counts.total}, status ${counts.status}, paid ${counts.paid}, payer ${counts.payer}`);
  for (const [kind, rows] of Object.entries(bad)) {
    for (const r of rows.slice(0, 10)) {
      if (kind === 'paid') {
        console.log(`  paid    ${r.number}: cache ${money(r.stored)} vs rows ${money(r.rows)} (gap ${money(r.gap)})`);
      } else if (kind === 'total') {
        console.log(`  total   ${r.number}: stored ${money(r.stored)} vs lines ${money(r.lines)} (implied ${money(r.implied)})`);
      } else {
        console.log(`  ${kind.padEnd(7)} ${r.number}: stored ${r.stored} vs implied ${r.implied}`);
      }
    }
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (total > 0) {
    console.error('\nmoney audit: FAILED — a cached figure disagrees with the rows it is a cache of');
    process.exitCode = 1;
  } else {
    console.log('money audit: every cached figure agrees with its rows');
  }
}

main().finally(() => prisma.$disconnect());
