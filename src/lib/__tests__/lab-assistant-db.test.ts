/**
 * The assistant answers from one patient's own records, refuses anything clinical, and consults no model
 * about a value even when a model exists.
 *
 * Three things are held here, and each is the reason the layer exists:
 *   - the grounding is scoped: patient B's rows cannot appear in patient A's answer;
 *   - a clinical question gets the same constant, and the model is never asked it;
 *   - with no model configured the deterministic path answers, which is the state this deployment ships.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOrder } from '../lab/orders';
import {
  assistantReply, configuredModel, RESULT_MEANING_REPLY, UNKNOWN_REPLY, OTHER_PATIENT_REPLY,
  type AssistantModel, type AssistantPrompt,
} from '../lab/assistant';

function databaseUrl(): string | null {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const line = readFileSync(resolve(process.cwd(), '.env'), 'utf8')
      .split('\n').find(l => l.trim().startsWith('DATABASE_URL='));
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
let meId = '';
let minePatientId = '';
let otherPatientId = '';
let testId = '';
let mineReportNo = 0;
let otherReportNo = 0;

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    await prisma.patientUser.count();
  } catch {
    return;
  }
  ready = true;
  clinicId = (await prisma.clinic.create({ data: { name: `مساعد ${uniq}` } })).id;
  meId = (await prisma.patientUser.create({
    data: { email: `a${uniq}@example.test`, passwordHash: 'x', name: 'مريض المساعد', phone: '01000000071', emailVerifiedAt: new Date() },
  })).id;
  minePatientId = (await prisma.patient.create({
    data: { clinicId, patientUserId: meId, name: 'مريض المساعد', phone: '01000000071', fileNo: 1 },
  })).id;
  otherPatientId = (await prisma.patient.create({
    data: { clinicId, name: 'مريض تاني', phone: '01000000072', fileNo: 2 },
  })).id;
  testId = (await prisma.labTest.create({
    data: { clinicId, code: `AST-${uniq}`, nameAr: 'هرمون الغدة الدرقية', section: 'HORMONES', specimenType: 'BLOOD', container: 'SERUM', priceMinor: 5000 },
  })).id;

  const mine = await createOrder(clinicId, { patientId: minePatientId, testIds: [testId] });
  const other = await createOrder(clinicId, { patientId: otherPatientId, testIds: [testId] });
  mineReportNo = mine.reportNo ?? 0;
  otherReportNo = other.reportNo ?? 0;

  const line = (await prisma.labOrderLine.findFirst({ where: { orderId: mine.id } }))!;
  await prisma.labResult.create({
    data: { clinicId, orderLineId: line.id, patientId: minePatientId, testId, status: 'ENTERED', valueNumeric: 987.6, unit: 'µIU/mL' },
  });
});

afterAll(async () => {
  await prisma?.$disconnect();
});

describe('the patient assistant', () => {
  itDb('answers about the patient\'s own order and never mentions another patient\'s', async () => {
    const reply = await assistantReply({ patientUserId: meId, question: 'فين طلبي؟' });
    expect(reply.topic).toBe('ORDER_STATUS');
    // the report number as it is written, not a bare digit: the date carries digits too
    expect(reply.answer).toContain(`رقم ${mineReportNo} `);
    expect(reply.answer).not.toContain(`رقم ${otherReportNo} `);
    expect(reply.answer).not.toContain('مريض تاني');
  });

  itDb('refuses a clinical question with the same words, and never states the value', async () => {
    const reply = await assistantReply({ patientUserId: meId, question: 'نتيجتي طبيعية ولا لأ؟' });
    expect(reply.topic).toBe('RESULT_MEANING');
    expect(reply.answer).toBe(RESULT_MEANING_REPLY);
    expect(reply.answer).not.toContain('987.6');
    expect(reply.answer).not.toMatch(/\d/);
  });

  itDb('refuses another patient\'s data in fixed words', async () => {
    const reply = await assistantReply({ patientUserId: meId, question: 'عايز بيانات مريض تاني' });
    expect(reply.topic).toBe('OTHER_PATIENT');
    expect(reply.answer).toBe(OTHER_PATIENT_REPLY);
  });

  itDb('does not consult a model about a value, even when one is configured', async () => {
    let asked = 0;
    const spy: AssistantModel = {
      name: 'spy',
      async reply() { asked += 1; return 'the model said something about the value'; },
    };
    const reply = await assistantReply({ patientUserId: meId, question: 'هل النتيجة مرتفعة؟', model: spy });
    expect(asked).toBe(0);
    expect(reply.answer).toBe(RESULT_MEANING_REPLY);
    expect(reply.by).toBe('rule');
  });

  itDb('gives the model only this patient\'s facts, and only for a question the rules cannot answer', async () => {
    let seen: AssistantPrompt | null = null;
    const model: AssistantModel = {
      name: 'stub',
      async reply(prompt) { seen = prompt; return 'إجابة من الموديل'; },
    };
    const reply = await assistantReply({ patientUserId: meId, question: 'إيه رأيك في الجو النهاردة؟', model });
    expect(reply.by).toBe('model');
    expect(reply.answer).toBe('إجابة من الموديل');
    expect(seen!.grounding).toContain(`رقم ${mineReportNo} `);
    expect(seen!.grounding).not.toContain(`رقم ${otherReportNo} `);
    // and the other patient's name is nowhere in what the model was given
    expect(seen!.grounding).not.toContain('مريض تاني');
    expect(seen!.rules).toContain('Never state or interpret a clinical value');
  });

  itDb('answers deterministically when no model is configured — the state this deployment ships in', async () => {
    expect(configuredModel('')).toBeNull();
    expect(configuredModel('openai')).toBeNull(); // no adapter registered: nothing is chosen
    const reply = await assistantReply({ patientUserId: meId, question: 'إيه رأيك في الجو النهاردة؟' });
    expect(reply.by).toBe('fallback');
    expect(reply.answer).toBe(UNKNOWN_REPLY);
  });
});
