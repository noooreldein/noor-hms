import type { Prisma } from '@prisma/client';

/**
 * Credit note numbering: CN-2026-0001.
 *
 * The invoice series taught the lesson: `count() + 1` reused numbers after a delete, and the
 * unique index then rejected the insert. This series is a counter row that only moves
 * forward, and the reservation happens inside the transaction that writes the note, so a
 * rollback gives the number back and no two documents can share one.
 *
 * The advisory lock is the part the invoice helper does not have. Read-then-increment lets
 * two desks issuing at the same moment read the same last number and take the same next one;
 * the collision surfaces weeks later in a filing rather than at the second press. A
 * transaction-scoped advisory lock on the clinic's series makes the second caller wait for
 * the first to commit, and the unique index on (clinicId, number) is the backstop if the
 * lock is ever bypassed.
 */
export const CREDIT_NOTE_NUMBER_PREFIX = 'CN';

export function formatCreditNoteNumber(year: number, sequence: number): string {
  return `${CREDIT_NOTE_NUMBER_PREFIX}-${year}-${String(sequence).padStart(4, '0')}`;
}

export async function nextCreditNoteNumber(
  tx: Prisma.TransactionClient,
  clinicId: string,
  year: number = new Date().getFullYear(),
): Promise<string> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`credit-note:${clinicId}`}))`;
  const row = await tx.creditNoteCounter.upsert({
    where: { clinicId },
    create: { clinicId, lastNumber: 1 },
    update: { lastNumber: { increment: 1 } },
    select: { lastNumber: true },
  });
  return formatCreditNoteNumber(year, row.lastNumber);
}
