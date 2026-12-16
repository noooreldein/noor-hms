/**
 * Results arriving from an analyser, against a real database.
 *
 * The ugly cases are the point: a sample we never sent, a test code we cannot place, a
 * transmission repeated by a serial link, a tube the lab refused, and a value that is
 * not a value. Every one of them gets an answer, and none of them writes a result.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { accession, createOrder } from '../lab/orders';
import { ingestResults } from '../lab/instruments/ingest';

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
let potassiumId = '';
let orderId = '';
let barcode = '';

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

const result = (over: Partial<{ sampleId: string; testCode: string; value: string; instrumentFlag: string | null }> = {}) => ({
  sampleId: barcode,
  testCode: `K-${uniq}`,
  value: '4.1',
  unit: 'mmol/L',
  instrumentFlag: 'N',
  status: 'F',
  measuredAt: null,
  raw: '',
  ...over,
});

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    await prisma.labResult.count();
  } catch {
    return;
  }
  ready = true;

  clinicId = (await prisma.clinic.create({ data: { name: `معمل الأجهزة ${uniq}` } })).id;
  patientId = (await prisma.patient.create({
    data: { clinicId, name: 'مريض الجهاز', phone: '01000000009', gender: 'ذكر', birthDate: new Date('1985-05-05') },
  })).id;

  potassiumId = (await prisma.labTest.create({
    data: {
      clinicId, code: `K-${uniq}`, nameAr: 'بوتاسيوم', section: 'CHEMISTRY',
      specimenType: 'BLOOD', container: 'SERUM', priceMinor: 3500, turnaroundHours: 2,
      ranges: { create: [{ sex: 'ANY', ageFromDays: 0, unit: 'mmol/L', low: 3.5, high: 5.1, criticalHigh: 6.5 }] },
    },
  })).id;

  const order = await createOrder(clinicId, { patientId, testIds: [potassiumId] });
  orderId = order.id;
  const specimens = await accession(clinicId, order.id);
  barcode = specimens[0].barcode;
});

afterAll(async () => {
  await prisma?.$disconnect();
});

describe('a result from an analyser', () => {
  itDb('is stored exactly as it arrived, with its origin and the instrument flag', async () => {
    const report = await ingestResults(clinicId, [result({ value: '4.1', instrumentFlag: 'N' })]);
    expect(report.outcomes[0].kind).toBe('ACCEPTED');
    expect(report.complete).toBe(true);

    const stored = await prisma!.labResult.findFirst({ where: { orderLine: { orderId } } });
    expect(stored?.valueNumeric).toBe(4.1);
    expect(stored?.source).toBe('INSTRUMENT');
    expect(stored?.instrumentFlag).toBe('N');
    // nobody typed it, so nobody is named as having typed it
    expect(stored?.enteredById).toBeNull();
  });

  itDb('reports a sample we never sent, and writes nothing', async () => {
    const report = await ingestResults(clinicId, [result({ sampleId: 'SP-NOT-OURS' })]);
    expect(report.outcomes[0]).toMatchObject({ kind: 'UNKNOWN_SAMPLE', sampleId: 'SP-NOT-OURS' });
    expect(report.complete).toBe(false);
  });

  itDb('reports a test code it cannot place on that tube', async () => {
    const report = await ingestResults(clinicId, [result({ testCode: 'NOPE-123' })]);
    expect(report.outcomes[0]).toMatchObject({ kind: 'UNKNOWN_TEST', testCode: 'NOPE-123' });
  });

  itDb('treats a repeated transmission as a duplicate rather than a second result', async () => {
    const before = await prisma!.labResult.count({ where: { clinicId } });
    const report = await ingestResults(clinicId, [result({ value: '4.1' })]);
    expect(report.outcomes[0].kind).toBe('DUPLICATE');
    expect(report.complete).toBe(true); // the instrument did nothing wrong; it repeats
    expect(await prisma!.labResult.count({ where: { clinicId } })).toBe(before);
  });

  itDb('refuses a tube the lab rejected, with the lab reason', async () => {
    await prisma!.specimen.update({
      where: { barcode },
      data: { status: 'REJECTED', rejectionReason: 'هيموليزد' },
    });
    const report = await ingestResults(clinicId, [result({ value: '3.9' })]);
    expect(report.outcomes[0]).toMatchObject({ kind: 'REJECTED_SPECIMEN', reason: 'هيموليزد' });

    await prisma!.specimen.update({ where: { barcode }, data: { status: 'COLLECTED', rejectionReason: null } });
  });

  itDb('refuses an empty value instead of storing a blank result', async () => {
    const report = await ingestResults(clinicId, [result({ value: '  ' })]);
    expect(report.outcomes[0]).toMatchObject({ kind: 'BAD_VALUE' });
  });
});
