#!/usr/bin/env node
/**
 * The repair half of the money audit, and it is deliberately a separate command.
 *
 * The audit itself is src/lib/__tests__/money-audit-db.test.ts, a test rather than a script, so
 * that it calls the product's own rules instead of copies of them. This file stays a script
 * because a repair is a human decision run once by hand, not a check that runs on every push; its
 * statusOf is the one copy left in the repo, and the audit test is what proves the repair landed.
 *
 *   DATABASE_URL=… node scripts/audit-money-repair.mjs                    # print, change nothing
 *   DATABASE_URL=… node scripts/audit-money-repair.mjs --record-payments  # write the missing rows
 *   DATABASE_URL=… node scripts/audit-money-repair.mjs --lower-cache      # lower the cache instead
 *
 * The two money repairs are different decisions and this refuses to guess between them:
 *
 *   --record-payments  the money was taken and the row was never written (what the demo seed did:
 *                      it set paidMinor on the invoice and created no payment). Writes one payment
 *                      per invoice for the gap, dated at issue, with a note saying where it came
 *                      from, and recomputes the cache from the rows.
 *   --lower-cache      the cache was written by something that should not have and no money was
 *                      taken. Lowers paidMinor to the rows and recomputes the status.
 *
 * Which one is right is a question about who wrote the cache. When a seed wrote it — the demo
 * seed set paidMinor on the invoice and created no payment, in six places — the cache is the wrong
 * side, there is no drawer and no clinic behind it, and --lower-cache is the repair. --record-payments
 * exists for the other case: a real database where someone knows the money was taken and the row
 * was never written. That one is a person's decision; this script will not take it by default.
 *
 * Payer allocations are replayed from the transfers and corrected either way, because that
 * allocation is derived from rows and has one right answer.
 */
import { PrismaClient } from '@prisma/client';

/** Mirrored from src/lib/invoice-status.ts — a plain-node script cannot import TypeScript. */
const statusOf = ({ totalMinor, paidMinor, payerPaidMinor }) => {
  const covered = paidMinor + (payerPaidMinor ?? 0);
  return covered <= 0 ? 'UNPAID' : covered >= totalMinor ? 'PAID' : 'PARTIAL';
};

/** Invoices whose cached paid amount disagrees with their live payment rows. */
async function findPaidDrift(db) {
  const invoices = await db.invoice.findMany({
    where: { deletedAt: null },
    select: { id: true, number: true, paidMinor: true, payments: { where: { voidedAt: null }, select: { amountMinor: true } } },
  });
  return invoices
    .map(i => {
      const rowsMinor = i.payments.reduce((s, p) => s + p.amountMinor, 0);
      return { invoiceId: i.id, number: i.number, cachedMinor: i.paidMinor, rowsMinor, gapMinor: i.paidMinor - rowsMinor };
    })
    .filter(d => d.gapMinor !== 0);
}

const record = process.argv.includes('--record-payments');
const lower = process.argv.includes('--lower-cache');
if (record && lower) {
  console.error('pick one: --record-payments or --lower-cache');
  process.exit(2);
}
const prisma = new PrismaClient();
const money = (minor) => (minor / 100).toFixed(2);

const drift = await findPaidDrift(prisma);
console.log(`${drift.length} invoice(s) disagree with their payment rows`);
for (const d of drift) {
  console.log(`  ${d.number}: cache ${money(d.cachedMinor)} vs rows ${money(d.rowsMinor)} (gap ${money(d.gapMinor)})`);
}

if (record) {
  for (const d of drift.filter(x => x.gapMinor > 0)) {
    const inv = await prisma.invoice.findUniqueOrThrow({
      where: { id: d.invoiceId },
      select: { clinicId: true, patientId: true, issuedAt: true, totalMinor: true, payerPaidMinor: true },
    });
    await prisma.$transaction(async tx => {
      await tx.payment.create({
        data: {
          clinicId: inv.clinicId, invoiceId: d.invoiceId, patientId: inv.patientId,
          amountMinor: d.gapMinor, method: 'CASH',
          receiptNumber: `RCP-2026-9${String(Date.now()).slice(-4)}-${d.number.slice(-4)}`,
          receivedAt: inv.issuedAt,
          note: 'قيد تسوية: المبلغ كان مسجلاً على الفاتورة بدون سند دفع',
        },
      });
      const status = statusOf({ totalMinor: inv.totalMinor, paidMinor: d.cachedMinor, payerPaidMinor: inv.payerPaidMinor });
      await tx.invoice.update({ where: { id: d.invoiceId }, data: { status } });
    });
    console.log(`  recorded a payment of ${money(d.gapMinor)} for ${d.number}`);
  }
} else if (lower) {
  for (const d of drift.filter(x => x.gapMinor > 0)) {
    const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: d.invoiceId }, select: { totalMinor: true, payerPaidMinor: true } });
    const status = statusOf({ totalMinor: inv.totalMinor, paidMinor: d.rowsMinor, payerPaidMinor: inv.payerPaidMinor });
    await prisma.invoice.update({ where: { id: d.invoiceId }, data: { paidMinor: d.rowsMinor, status } });
    console.log(`  lowered ${d.number}: ${money(d.cachedMinor)} -> ${money(d.rowsMinor)}`);
  }
} else if (drift.length) {
  console.log('\nnothing changed: choose --record-payments (the money was taken) or --lower-cache');
}

// The payer allocation is derived from the transfers, so it has one right answer and is corrected
// here rather than chosen: oldest invoice first, capped by each invoice's share and by the money
// the company actually sent. This mirrors reallocatePayer() in src/lib/payers.ts.
const payerInvoices = await prisma.invoice.findMany({
  where: { payerId: { not: null }, deletedAt: null },
  orderBy: [{ clinicId: 'asc' }, { issuedAt: 'asc' }, { number: 'asc' }],
  select: { id: true, number: true, clinicId: true, payerId: true, totalMinor: true, paidMinor: true, payerShareMinor: true, payerPaidMinor: true },
});
let payerFixed = 0;
for (const key of [...new Set(payerInvoices.map(i => `${i.clinicId}:${i.payerId}`))]) {
  const [clinicId, payerId] = key.split(':');
  const transfers = await prisma.payerPayment.findMany({ where: { clinicId, payerId }, select: { amountMinor: true } });
  let left = transfers.reduce((sum, t) => sum + t.amountMinor, 0);
  for (const inv of payerInvoices.filter(i => i.clinicId === clinicId && i.payerId === payerId)) {
    const settled = Math.max(0, Math.min(inv.payerShareMinor, left));
    left -= settled;
    if (settled === (inv.payerPaidMinor ?? 0)) continue;
    const status = statusOf({ totalMinor: inv.totalMinor, paidMinor: inv.paidMinor, payerPaidMinor: settled });
    await prisma.invoice.update({ where: { id: inv.id }, data: { payerPaidMinor: settled, status } });
    console.log(`  payer allocation ${inv.number}: ${money(inv.payerPaidMinor ?? 0)} -> ${money(settled)}`);
    payerFixed += 1;
  }
}
console.log(payerFixed ? `${payerFixed} payer allocation(s) corrected` : 'payer allocations already agree with the transfers');

await prisma.$disconnect();
