/**
 * The test catalogue as something managed rather than typed once.
 *
 * A price, a turnaround, a container: each is a fact that other things depend on — a bill
 * already issued, a report already printed, a tube already chosen. So a change writes two
 * things: the new value on the test, because the next order needs it, and a row saying what
 * it was, what it became, when it takes effect, who did it and why. Nothing is edited in
 * place without a trace, and nothing that was already issued changes retroactively.
 */
import { prisma } from '../db';

/** The fields a lab may change, and what a change to each one means. */
export const EDITABLE_FIELDS = ['priceMinor', 'turnaroundHours', 'section', 'container', 'specimenType', 'nameAr', 'unit', 'active'] as const;
export type EditableField = typeof EDITABLE_FIELDS[number];

export interface ChangeInput {
  clinicId: string;
  testId: string;
  field: EditableField;
  value: string | number | boolean;
  effectiveFrom?: Date;
  reason?: string | null;
  changedById: string;
}

export type ChangeOutcome =
  | { ok: true; change: { field: string; oldValue: string | null; newValue: string | null; effectiveFrom: Date } }
  | { ok: false; reason: 'NOT_FOUND' | 'NOT_EDITABLE' | 'UNCHANGED' | 'BAD_VALUE' | 'REASON_REQUIRED' | 'FUTURE_NOT_ALLOWED' };

/** A price change is the one that needs a reason: it is money somebody will ask about. */
const REASON_REQUIRED: EditableField[] = ['priceMinor'];

export async function changeTest(input: ChangeInput): Promise<ChangeOutcome> {
  if (!EDITABLE_FIELDS.includes(input.field)) return { ok: false, reason: 'NOT_EDITABLE' };

  const test = await prisma.labTest.findFirst({
    where: { id: input.testId, clinicId: input.clinicId, deletedAt: null },
  });
  if (!test) return { ok: false, reason: 'NOT_FOUND' };

  const before = (test as any)[input.field];
  const after = coerce(input.field, input.value);
  if (after === null) return { ok: false, reason: 'BAD_VALUE' };
  if (String(before ?? '') === String(after)) return { ok: false, reason: 'UNCHANGED' };
  if (REASON_REQUIRED.includes(input.field) && !input.reason?.trim()) return { ok: false, reason: 'REASON_REQUIRED' };

  // One reading, not two. The test row holds one price, so a change takes effect when it is
  // made: a future date would mean the row already carries a price the lab has not started
  // charging, and an order placed before the date would be billed early. Scheduled pricing
  // needs the price to live in its own dated table with the catalogue read resolving by
  // date, and the test row to hold no price at all — until then a future date is refused
  // here rather than quietly half-applied.
  const now = new Date();
  const effectiveFrom = input.effectiveFrom ?? now;
  if (effectiveFrom.getTime() > now.getTime()) return { ok: false, reason: 'FUTURE_NOT_ALLOWED' };
  const [, change] = await prisma.$transaction([
    prisma.labTest.update({ where: { id: test.id }, data: { [input.field]: after } }),
    prisma.labTestChange.create({
      data: {
        clinicId: input.clinicId,
        testId: test.id,
        field: input.field,
        oldValue: before == null ? null : String(before),
        newValue: String(after),
        effectiveFrom,
        reason: input.reason?.trim() || null,
        changedById: input.changedById,
      },
    }),
  ]);

  return { ok: true, change: { field: change.field, oldValue: change.oldValue, newValue: change.newValue, effectiveFrom: change.effectiveFrom } };
}

function coerce(field: EditableField, value: string | number | boolean): string | number | boolean | null {
  switch (field) {
    case 'priceMinor':
    case 'turnaroundHours': {
      const n = Number(value);
      if (!Number.isFinite(n) || n < 0) return null;
      return Math.round(n);
    }
    case 'active':
      return value === true || value === 'true';
    default: {
      const text = String(value ?? '').trim();
      return text.length ? text : null;
    }
  }
}

/** The catalogue as it stands, with each test's last change for context. */
export async function catalogue(clinicId: string) {
  const tests = await prisma.labTest.findMany({
    where: { clinicId, deletedAt: null },
    orderBy: [{ section: 'asc' }, { nameAr: 'asc' }],
    include: { ranges: true },
  });
  const changes = await prisma.labTestChange.findMany({
    where: { clinicId },
    orderBy: { changedAt: 'desc' },
    take: 500,
  });
  const lastChange = new Map<string, typeof changes[number]>();
  for (const c of changes) if (!lastChange.has(c.testId)) lastChange.set(c.testId, c);

  return tests.map(t => ({
    id: t.id, code: t.code, nameAr: t.nameAr, nameEn: t.nameEn, unit: t.unit, section: t.section,
    specimenType: t.specimenType, container: t.container, turnaroundHours: t.turnaroundHours,
    priceMinor: t.priceMinor, active: t.active, ranges: t.ranges.length,
    lastChange: lastChange.get(t.id) ?? null,
  }));
}

/** Everything that happened to one test, newest first. */
export async function testHistory(clinicId: string, testId: string) {
  return prisma.labTestChange.findMany({
    where: { clinicId, testId },
    orderBy: { effectiveFrom: 'desc' },
  });
}
