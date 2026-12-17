/**
 * A box of samples from a branch to the central lab.
 *
 * The rules a courier's day depends on, against a real database: only a drawn sample is packed, a
 * sample travels once, a barcode that is missing or rejected has to say why, and the box refuses to
 * close while any barcode in it has no answer.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOrder } from '../lab/orders';
import { packTransfer, dispatchTransfer, receiveItem, closeTransfer, transferWorklist, listTransfers } from '../lab/transfers';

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
    await prisma.labTransfer.count();
  } catch {
    return;
  }
  ready = true;
  clinicId = (await prisma.clinic.create({ data: { name: `معمل التحويل ${uniq}` } })).id;
  patientId = (await prisma.patient.create({
    data: { clinicId, name: 'مريض التحويل', phone: '01000000061', gender: 'أنثى', birthDate: new Date('1991-03-03') },
  })).id;
  testId = (await prisma.labTest.create({
    data: {
      clinicId, code: `TRF-${uniq}`, nameAr: 'تحليل للتحويل', nameEn: 'Transfer test',
      section: 'CHEMISTRY', specimenType: 'BLOOD', container: 'SERUM', priceMinor: 5000, unit: 'mg/dL',
    },
  })).id;
});

afterAll(async () => {
  await prisma?.$disconnect();
});

/** A drawn sample sitting in the branch, waiting for a box. */
async function collectedSample(barcode: string) {
  const order = await createOrder(clinicId, { patientId, testIds: [testId] });
  return prisma!.specimen.create({
    data: { clinicId, orderId: order.id, barcode, container: 'SERUM', status: 'COLLECTED', collectedAt: new Date() },
  });
}

describe('a transfer box', () => {
  itDb('packs only a drawn sample, numbers itself, and takes the sample off the worklist', async () => {
    const s = await collectedSample(`TR${uniq}A1`);
    expect((await transferWorklist(clinicId)).some(w => w.id === s.id)).toBe(true);

    const transfer = await packTransfer(clinicId, { specimenIds: [s.id], toLab: 'المعمل المركزي', courier: 'محمد السيد' });
    expect(transfer.number).toMatch(/^TRF-\d{4}-\d{4}$/);
    expect(transfer.fromBranch).toContain('معمل التحويل');
    expect(transfer.items).toHaveLength(1);
    // a packed sample is off the branch worklist: it is not waiting for a box any more
    expect((await transferWorklist(clinicId)).some(w => w.id === s.id)).toBe(false);
  });

  itDb('refuses a sample that is only labelled, and refuses the same sample in two boxes', async () => {
    const order = await createOrder(clinicId, { patientId, testIds: [testId] });
    const labelled = await prisma!.specimen.create({
      data: { clinicId, orderId: order.id, barcode: `TR${uniq}B1`, status: 'LABELLED' },
    });
    await expect(packTransfer(clinicId, { specimenIds: [labelled.id], toLab: 'المعمل المركزي' })).rejects.toThrow();

    const s = await collectedSample(`TR${uniq}B2`);
    await packTransfer(clinicId, { specimenIds: [s.id], toLab: 'المعمل المركزي' });
    await expect(packTransfer(clinicId, { specimenIds: [s.id], toLab: 'المعمل المركزي' })).rejects.toThrow();
  });

  itDb('dispatch moves the specimen to IN_TRANSIT, and a missing barcode has to say why', async () => {
    const s = await collectedSample(`TR${uniq}C1`);
    const t = await packTransfer(clinicId, { specimenIds: [s.id], toLab: 'المعمل المركزي' });
    await dispatchTransfer(clinicId, t.id);
    expect((await prisma!.specimen.findUnique({ where: { id: s.id } }))!.status).toBe('IN_TRANSIT');

    await expect(receiveItem(clinicId, t.id, { barcode: s.barcode, status: 'MISSING' })).rejects.toThrow();
    await expect(receiveItem(clinicId, t.id, { barcode: 'NOPE', status: 'RECEIVED' })).rejects.toThrow();
  });

  itDb('closes only when every barcode is answered, and a rejection carries its reason onto the specimen', async () => {
    const a = await collectedSample(`TR${uniq}D1`);
    const b = await collectedSample(`TR${uniq}D2`);
    const t = await packTransfer(clinicId, { specimenIds: [a.id, b.id], toLab: 'المعمل المركزي' });
    await dispatchTransfer(clinicId, t.id);

    await receiveItem(clinicId, t.id, { barcode: a.barcode, status: 'RECEIVED' });
    expect((await prisma!.specimen.findUnique({ where: { id: a.id } }))!.status).toBe('RECEIVED');
    // one barcode still unanswered: the box does not close
    await expect(closeTransfer(clinicId, t.id)).rejects.toThrow();

    await receiveItem(clinicId, t.id, { barcode: b.barcode, status: 'REJECTED', reason: 'أنبوب غلط' });
    const rejected = await prisma!.specimen.findUnique({ where: { id: b.id } });
    expect(rejected!.status).toBe('REJECTED');
    expect(rejected!.rejectionReason).toBe('أنبوب غلط');

    const closed = await closeTransfer(clinicId, t.id);
    expect(closed.status).toBe('CLOSED');
    // and a closed box takes no more answers
    await expect(receiveItem(clinicId, t.id, { barcode: b.barcode, status: 'RECEIVED' })).rejects.toThrow();
  });

  itDb('the counts on a box add up to the specimens in it, whatever the mix of answers', async () => {
    const a = await collectedSample(`TR${uniq}F1`);
    const b = await collectedSample(`TR${uniq}F2`);
    const c = await collectedSample(`TR${uniq}F3`);
    const t = await packTransfer(clinicId, { specimenIds: [a.id, b.id, c.id], toLab: 'المعمل المركزي' });
    await dispatchTransfer(clinicId, t.id);
    await receiveItem(clinicId, t.id, { barcode: a.barcode, status: 'RECEIVED' });
    await receiveItem(clinicId, t.id, { barcode: b.barcode, status: 'MISSING', reason: 'ضاعت في العربية' });

    const row = (await listTransfers(clinicId)).find(x => x.id === t.id)!;
    expect(row.counts.total).toBe(3);
    // one received, one missing, one still unanswered: three answers for three specimens, and the
    // header the desk reads has to say exactly that
    const sum = row.counts.received + row.counts.missing + row.counts.rejected + row.counts.packed + row.counts.other;
    expect(sum).toBe(row.counts.total);
    expect(row.counts.received).toBe(1);
    expect(row.counts.missing).toBe(1);
    expect(row.counts.packed).toBe(1);
  });

  itDb('a sample recorded missing can still turn up and be received', async () => {
    const s = await collectedSample(`TR${uniq}E1`);
    const t = await packTransfer(clinicId, { specimenIds: [s.id], toLab: 'المعمل المركزي' });
    await dispatchTransfer(clinicId, t.id);
    await receiveItem(clinicId, t.id, { barcode: s.barcode, status: 'MISSING', reason: 'مش في الصندوق' });
    const found = await receiveItem(clinicId, t.id, { barcode: s.barcode, status: 'RECEIVED' });
    expect(found!.status).toBe('RECEIVED');
    expect((await prisma!.specimen.findUnique({ where: { id: s.id } }))!.status).toBe('RECEIVED');
  });
});
