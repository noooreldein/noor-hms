/**
 * The approval covers the file, not only the words.
 *
 * A result-ready notice is the printed report. Approving one with no report attached, or
 * sending a report whose bytes changed after the approval, are the two failures this test
 * file exists to prevent.
 */
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { approveNotice, attachFile, markSent, prepareNotice } from '../lab/notices';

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
let dir = '';

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    await prisma.labNotice.count();
  } catch {
    return;
  }
  ready = true;
  dir = mkdtempSync(join(tmpdir(), 'notice-'));
  clinicId = (await prisma.clinic.create({ data: { name: `معمل الملفات ${uniq}` } })).id;
  patientId = (await prisma.patient.create({
    data: { clinicId, name: 'مريض الملف', phone: '01000000012', gender: 'ذكر', birthDate: new Date('1980-03-03') },
  })).id;
});

afterAll(async () => {
  await prisma?.$disconnect();
});

describe('a result-ready notice', () => {
  itDb('cannot be approved without the printed report attached', async () => {
    const notice = await prepareNotice({ clinicId, patientId, body: 'التقرير جاهز', preparedById: 'desk-1' });
    expect(await approveNotice(clinicId, notice.id, { id: 'manager-1', canApprove: true }))
      .toEqual({ ok: false, reason: 'NO_FILE' });
  });

  itDb('records the hash and size of the file it carries', async () => {
    const notice = await prepareNotice({ clinicId, patientId, body: 'التقرير جاهز', preparedById: 'desk-1' });
    const file = join(dir, 'report.pdf');
    writeFileSync(file, '%PDF-1.4 first rendering');

    const attached = await attachFile(clinicId, notice.id, file);
    expect(attached.ok).toBe(true);
    if (attached.ok) {
      expect(attached.notice.fileHash).toMatch(/^[0-9a-f]{64}$/);
      expect(attached.notice.fileBytes).toBeGreaterThan(0);
    }
  });

  itDb('refuses to send a report whose bytes changed after the approval', async () => {
    const notice = await prepareNotice({ clinicId, patientId, body: 'التقرير جاهز', preparedById: 'desk-1' });
    const file = join(dir, 'report-2.pdf');
    writeFileSync(file, '%PDF-1.4 approved rendering');
    await attachFile(clinicId, notice.id, file);
    expect((await approveNotice(clinicId, notice.id, { id: 'manager-1', canApprove: true })).ok).toBe(true);

    // the file is re-rendered after approval: the approval was for the old bytes
    writeFileSync(file, '%PDF-1.4 a different rendering');
    expect(await markSent(clinicId, notice.id, 'desk-1')).toEqual({ ok: false, reason: 'FILE_CHANGED' });

    // put the approved bytes back and it goes
    writeFileSync(file, '%PDF-1.4 approved rendering');
    expect((await markSent(clinicId, notice.id, 'desk-1')).ok).toBe(true);
  });

  itDb('refuses to attach a file after the notice was approved', async () => {
    const notice = await prepareNotice({ clinicId, patientId, body: 'التقرير جاهز', preparedById: 'desk-1' });
    const file = join(dir, 'report-3.pdf');
    writeFileSync(file, '%PDF-1.4 x');
    await attachFile(clinicId, notice.id, file);
    await approveNotice(clinicId, notice.id, { id: 'manager-1', canApprove: true });

    const other = join(dir, 'report-4.pdf');
    writeFileSync(other, '%PDF-1.4 y');
    expect(await attachFile(clinicId, notice.id, other)).toEqual({ ok: false, reason: 'BAD_STATE' });
  });
});
