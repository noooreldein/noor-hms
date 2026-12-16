/**
 * The approval gate, against a real database.
 *
 * The rule: nothing goes out without a named person approving the exact words. These
 * tests hold the parts that are easy to get subtly wrong — that an approval binds the
 * text the approver read, that a later edit cannot ride out on it, and that an
 * unapproved notice cannot be marked sent.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { approveNotice, cancelNotice, editNotice, markSent, pendingNotices, prepareNotice, resultReadyText } from '../lab/notices';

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
  clinicId = (await prisma.clinic.create({ data: { name: `معمل الإشعارات ${uniq}` } })).id;
  patientId = (await prisma.patient.create({
    data: { clinicId, name: 'مريض الإشعار', phone: '01000000011', gender: 'أنثى', birthDate: new Date('1992-02-02') },
  })).id;
});

afterAll(async () => {
  await prisma?.$disconnect();
});

// These tests are about the words and the approval, so they use a kind that does not
// require the printed report to be attached; the file rule has its own test file.
const OTHER = 'OTHER' as const;

describe('a notice', () => {
  itDb('is prepared with the words that will go out, and waits as a draft', async () => {
    const body = resultReadyText({ labName: 'معمل النيل' });
    const notice = await prepareNotice({ clinicId, patientId, body, preparedById: 'desk-1' });
    expect(notice.status).toBe('DRAFT');
    expect(notice.approvedAt).toBeNull();
    // the sentence is fixed: no name, no test, no values — the report number lives in the
    // attached document, not in the message
    expect(notice.body).toContain('تقرير التحاليل جاهز للاستلام');
    expect(notice.body).not.toMatch(/فاطمة|HbA1c|الهيموجلوبين/);

    const queue = await pendingNotices(clinicId);
    expect(queue.some(n => n.id === notice.id)).toBe(true);
  });

  itDb('stores the text the approver read, not a template', async () => {
    const notice = await prepareNotice({ clinicId, patientId, body: 'النتيجة جاهزة', preparedById: 'desk-1', kind: OTHER });
    const approved = await approveNotice(clinicId, notice.id, { id: 'manager-1', canApprove: true });
    expect(approved.ok).toBe(true);

    const stored = await prisma!.labNotice.findUnique({ where: { id: notice.id } });
    expect(stored?.status).toBe('APPROVED');
    expect(stored?.approvedById).toBe('manager-1');
    expect(stored?.approvedBody).toBe('النتيجة جاهزة');
    expect(stored?.approvedAt).not.toBeNull();
  });

  itDb('refuses an approval from someone without the right, and a second approval', async () => {
    const notice = await prepareNotice({ clinicId, patientId, body: 'نص', preparedById: 'desk-1', kind: OTHER });
    expect(await approveNotice(clinicId, notice.id, { id: 'intern-1', canApprove: false }))
      .toEqual({ ok: false, reason: 'SAME_PERSON' });
    expect((await approveNotice(clinicId, notice.id, { id: 'manager-1', canApprove: true })).ok).toBe(true);
    expect(await approveNotice(clinicId, notice.id, { id: 'manager-2', canApprove: true }))
      .toEqual({ ok: false, reason: 'BAD_STATE' });
  });

  itDb('cannot be marked sent before it is approved', async () => {
    const notice = await prepareNotice({ clinicId, patientId, body: 'نص', preparedById: 'desk-1', kind: OTHER });
    expect(await markSent(clinicId, notice.id, 'desk-1')).toEqual({ ok: false, reason: 'BAD_STATE' });
  });

  itDb('cannot be sent after the words changed under an approval', async () => {
    const notice = await prepareNotice({ clinicId, patientId, body: 'النتيجة جاهزة', preparedById: 'desk-1', kind: OTHER });
    await approveNotice(clinicId, notice.id, { id: 'manager-1', canApprove: true });

    // an edit after approval is refused outright, so the only way the body could move is
    // a direct write — which the send check catches anyway
    expect(await editNotice(clinicId, notice.id, 'نص تاني')).toEqual({ ok: false, reason: 'BAD_STATE' });
    await prisma!.labNotice.update({ where: { id: notice.id }, data: { body: 'نص اتغير بعد الاعتماد' } });
    expect(await markSent(clinicId, notice.id, 'desk-1')).toEqual({ ok: false, reason: 'BODY_CHANGED' });
  });

  itDb('records who sent it, only once the approved words match', async () => {
    const notice = await prepareNotice({ clinicId, patientId, body: 'النتيجة جاهزة', preparedById: 'desk-1', kind: OTHER });
    await approveNotice(clinicId, notice.id, { id: 'manager-1', canApprove: true });
    expect((await markSent(clinicId, notice.id, 'desk-1')).ok).toBe(true);

    const stored = await prisma!.labNotice.findUnique({ where: { id: notice.id } });
    expect(stored?.status).toBe('SENT');
    expect(stored?.sentById).toBe('desk-1');
    expect(stored?.sentAt).not.toBeNull();
  });

  itDb('can be cancelled before it goes out, and not after', async () => {
    const notice = await prepareNotice({ clinicId, patientId, body: 'نص', preparedById: 'desk-1', kind: OTHER });
    expect((await cancelNotice(clinicId, notice.id, 'desk-1')).ok).toBe(true);
    expect(await approveNotice(clinicId, notice.id, { id: 'manager-1', canApprove: true }))
      .toEqual({ ok: false, reason: 'BAD_STATE' });
  });
});
