/**
 * The approval covers the whole dispatch, not one part of it.
 *
 * A report that cannot be tampered with but can be addressed to the wrong patient looks
 * correct at every step, so the recipient is approved like the words and the file: a number
 * that moved since approval sends the notice back, and a report belonging to another patient
 * never gets attached in the first place.
 */
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { approveNotice, attachReport, markSent, prepareNotice } from '../lab/notices';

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
let patientA = '';
let patientB = '';
let orderA = '';
let orderB = '';
let dir = '';

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

/** The renderer writes one file per notice; the tests write the same shape. */
async function pdf(name: string, text = '%PDF-1.4 report'): Promise<string> {
  const file = join(dir, name);
  writeFileSync(file, text);
  return file;
}

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    await prisma.labNotice.count();
  } catch {
    return;
  }
  ready = true;
  dir = mkdtempSync(join(tmpdir(), 'dispatch-'));
  clinicId = (await prisma.clinic.create({ data: { name: `معمل الإرسال ${uniq}` } })).id;
  patientA = (await prisma.patient.create({ data: { clinicId, name: 'مريض أ', phone: '01000000021', gender: 'ذكر', birthDate: new Date('1990-01-01') } })).id;
  patientB = (await prisma.patient.create({ data: { clinicId, name: 'مريض ب', phone: '01000000022', gender: 'أنثى', birthDate: new Date('1991-01-01') } })).id;
  orderA = (await prisma.labOrder.create({ data: { clinicId, patientId: patientA, reportNo: 9001 } })).id;
  orderB = (await prisma.labOrder.create({ data: { clinicId, patientId: patientB, reportNo: 9002 } })).id;
});

afterAll(async () => {
  await prisma?.$disconnect();
});

describe('a dispatch', () => {
  itDb('is refused when the patient number moved after approval, and sends once it is back', async () => {
    const notice = await prepareNotice({
      clinicId, patientId: patientA, orderId: orderA, body: 'التقرير جاهز',
      preparedById: 'desk-1', recipientAddress: '01000000021',
    });
    await attachReport(clinicId, notice.id, await pdf(`notice-${notice.id}.pdf`), orderA);
    expect((await approveNotice(clinicId, notice.id, { id: 'manager-1', canApprove: true })).ok).toBe(true);

    await prisma!.patient.update({ where: { id: patientA }, data: { phone: '01099999999' } });
    expect(await markSent(clinicId, notice.id, 'desk-1')).toEqual({ ok: false, reason: 'RECIPIENT_CHANGED' });

    await prisma!.patient.update({ where: { id: patientA }, data: { phone: '01000000021' } });
    expect((await markSent(clinicId, notice.id, 'desk-1')).ok).toBe(true);
  });

  itDb('refuses a report belonging to another patient at attach time', async () => {
    const notice = await prepareNotice({
      clinicId, patientId: patientA, orderId: orderA, body: 'التقرير جاهز',
      preparedById: 'desk-1', recipientAddress: '01000000021',
    });
    // the notice is for patient A; the report being attached belongs to patient B's order
    expect(await attachReport(clinicId, notice.id, await pdf(`notice-${notice.id}.pdf`), orderB))
      .toEqual({ ok: false, reason: 'PATIENT_MISMATCH' });

    const stored = await prisma!.labNotice.findUnique({ where: { id: notice.id } });
    expect(stored?.fileHash).toBeNull();
  });

  itDb('refuses a file that is not this notice’s own report', async () => {
    const notice = await prepareNotice({
      clinicId, patientId: patientA, orderId: orderA, body: 'التقرير جاهز',
      preparedById: 'desk-1', recipientAddress: '01000000021',
    });
    const someoneElses = await pdf('notice-someone-else.pdf');
    expect(await attachReport(clinicId, notice.id, someoneElses, orderA))
      .toEqual({ ok: false, reason: 'WRONG_FILE' });
  });

  itDb('accepts the right patient’s report for the same notice', async () => {
    const notice = await prepareNotice({
      clinicId, patientId: patientA, orderId: orderA, body: 'التقرير جاهز',
      preparedById: 'desk-1', recipientAddress: '01000000021',
    });
    const attached = await attachReport(clinicId, notice.id, await pdf(`notice-${notice.id}.pdf`), orderA);
    expect(attached.ok).toBe(true);
  });

  itDb('records the recipient and channel on the approval itself', async () => {
    const notice = await prepareNotice({
      clinicId, patientId: patientA, orderId: orderA, body: 'التقرير جاهز', channel: 'PORTAL',
      preparedById: 'desk-1', recipientAddress: '01000000021',
    });
    await attachReport(clinicId, notice.id, await pdf(`notice-${notice.id}.pdf`), orderA);
    await approveNotice(clinicId, notice.id, { id: 'manager-1', canApprove: true });

    const stored = await prisma!.labNotice.findUnique({ where: { id: notice.id } });
    expect(stored?.approvedRecipient).toBe('01000000021');
    expect(stored?.approvedChannel).toBe('PORTAL');
  });
});
