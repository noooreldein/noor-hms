/**
 * A home visit: assigned, collected, back at the lab — or missed with a reason.
 *
 * The transitions are the rules a collector's day depends on, so they are tested against a real
 * database: a visit cannot be collected before someone is assigned to it, a missed visit has to say
 * why, the order follows to COLLECTED, and the sheet a collector carries names tubes and no values.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOrder } from '../lab/orders';
import { assignVisit, collectVisit, receiveVisit, missVisit, reopenVisit, dayVisits, routeSheet } from '../lab/collection';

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
    await prisma.labCollectionVisit.count();
  } catch {
    return;
  }
  ready = true;
  clinicId = (await prisma.clinic.create({ data: { name: `معمل الزيارات ${uniq}` } })).id;
  patientId = (await prisma.patient.create({
    data: { clinicId, name: 'مريض الزيارات', phone: '01000000051', gender: 'أنثى', birthDate: new Date('1990-05-05') },
  })).id;
  testId = (await prisma.labTest.create({
    data: {
      clinicId, code: `VISIT-${uniq}`, nameAr: 'تحليل للزيارة', nameEn: 'Visit test',
      section: 'CHEMISTRY', specimenType: 'BLOOD', container: 'SERUM', priceMinor: 5000, unit: 'mg/dL',
    },
  })).id;
});

afterAll(async () => {
  await prisma?.$disconnect();
});

/** An order with a home visit for tomorrow morning. */
async function homeOrder(hour = 9) {
  const start = new Date();
  start.setDate(start.getDate() + 1);
  start.setHours(hour, 0, 0, 0);
  const end = new Date(start.getTime() + 2 * 3600 * 1000);
  const order = await createOrder(clinicId, {
    patientId, testIds: [testId], homeCollection: true,
    homeAddress: '12 شارع الجمهورية، المنصورة', homeSlotAt: start, homeSlotEndAt: end,
  });
  const visit = await prisma!.labCollectionVisit.findUnique({ where: { orderId: order.id } });
  return { order, visit: visit!, start, end };
}

describe('a home visit', () => {
  itDb('is opened with the order, for the window the desk sold', async () => {
    const { order, visit, start, end } = await homeOrder();
    expect(visit).not.toBeNull();
    expect(visit.status).toBe('REQUESTED');
    expect(visit.windowStart.getTime()).toBe(start.getTime());
    expect(visit.windowEnd.getTime()).toBe(end.getTime());
    expect(visit.address).toContain('شارع الجمهورية');
    expect(visit.orderId).toBe(order.id);
  });

  itDb('cannot be collected before someone is assigned to it', async () => {
    const { visit } = await homeOrder(11);
    await expect(collectVisit(clinicId, visit.id)).rejects.toThrow();
  });

  itDb('moves assigned -> collected -> received, and the order follows to collected', async () => {
    const { order, visit } = await homeOrder(13);
    const assigned = await assignVisit(clinicId, visit.id, { collectorName: 'هدى الشافعي', routeOrder: 1 });
    expect(assigned.status).toBe('ASSIGNED');
    expect(assigned.collectorName).toBe('هدى الشافعي');

    const collected = await collectVisit(clinicId, visit.id);
    expect(collected.status).toBe('COLLECTED');
    expect((await prisma!.labOrder.findUnique({ where: { id: order.id } }))!.status).toBe('COLLECTED');

    const received = await receiveVisit(clinicId, visit.id);
    expect(received.status).toBe('RECEIVED');
    // and a received visit is a dead end: there is nothing left to record on the road
    await expect(missVisit(clinicId, visit.id, 'مفيش حد')).rejects.toThrow();
  });

  itDb('a missed visit has to say why, and can be reopened for another day', async () => {
    const { visit } = await homeOrder(15);
    await assignVisit(clinicId, visit.id, { collectorName: 'هدى الشافعي' });
    await expect(missVisit(clinicId, visit.id, '')).rejects.toThrow();
    const missed = await missVisit(clinicId, visit.id, 'مفيش حد في البيت');
    expect(missed.status).toBe('MISSED');
    expect(missed.missedReason).toBe('مفيش حد في البيت');

    const reopened = await reopenVisit(clinicId, visit.id);
    expect(reopened.status).toBe('REQUESTED');
    expect(reopened.collectorName).toBeNull();
  });

  itDb('labels the tubes at assignment, and the draw turns a label into a sample', async () => {
    const { order, visit } = await homeOrder(17);
    // nothing to scan before someone is assigned: a collector labels the tube at the door
    expect(await prisma!.specimen.count({ where: { orderId: order.id } })).toBe(0);

    await assignVisit(clinicId, visit.id, { collectorName: 'هدى الشافعي', routeOrder: 3 });
    const labelled = await prisma!.specimen.findMany({ where: { orderId: order.id } });
    expect(labelled.length).toBeGreaterThan(0);
    expect(labelled.every(sp => sp.status === 'LABELLED')).toBe(true);
    expect(labelled.every(sp => sp.collectedAt === null)).toBe(true);
    expect(labelled.every(sp => /^L\d{6}[0-9A-F]{6}$/.test(sp.barcode))).toBe(true);

    await collectVisit(clinicId, visit.id);
    const collected = await prisma!.specimen.findMany({ where: { orderId: order.id } });
    expect(collected.every(sp => sp.status === 'COLLECTED')).toBe(true);
    expect(collected.every(sp => sp.collectedAt !== null)).toBe(true);
    // the barcode does not change between the label and the draw: it is the same tube
    expect(collected.map(sp => sp.barcode).sort()).toEqual(labelled.map(sp => sp.barcode).sort());
  });

  itDb('the day list and the route sheet name tubes, never values', async () => {
    const { start } = await homeOrder(9);
    const day = new Date(start);
    const visits = await dayVisits(clinicId, day);
    expect(visits.length).toBeGreaterThan(0);
    const first = visits[0];
    expect(first.order.tubes).toContain('SERUM');
    // the sheet a collector carries has no clinical content in it at all
    const sheet = await routeSheet(clinicId, day, first.collectorName ?? 'هدى الشافعي');
    expect(sheet.clinical).toBe(false);
    const json = JSON.stringify(sheet);
    expect(json).not.toContain('mg/dL');
    expect(json).not.toContain('valueNumeric');
    expect(json).not.toContain('تحليل للزيارة');
  });
});
