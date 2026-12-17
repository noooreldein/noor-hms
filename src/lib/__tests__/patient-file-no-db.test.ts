/**
 * The file number.
 *
 * A lab says this number out loud, so it is per clinic, sequential, assigned in creation order and
 * never reused. It is not a database id, and it must never be derived from one.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { nextFileNo, assignFileNo, formatFileNo } from '../patient-file-no';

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
let otherClinicId = '';

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    await prisma.patient.count();
  } catch {
    return;
  }
  ready = true;
  clinicId = (await prisma.clinic.create({ data: { name: `معمل الملفات ${uniq}` } })).id;
  otherClinicId = (await prisma.clinic.create({ data: { name: `معمل تاني ${uniq}` } })).id;
});

afterAll(async () => {
  await prisma?.$disconnect();
});

describe('the file number', () => {
  itDb('starts at 1 in a clinic, moves forward, and is per clinic', async () => {
    expect(await nextFileNo(clinicId)).toBe(1);
    const first = await prisma!.patient.create({ data: { clinicId, name: 'أول مريض', phone: '01000000081', fileNo: 1 } });
    expect(await nextFileNo(clinicId)).toBe(2);
    // another clinic has its own sequence: file numbers are not global
    expect(await nextFileNo(otherClinicId)).toBe(1);
    expect(first.fileNo).toBe(1);
  });

  itDb('two patients cannot share a number in one clinic', async () => {
    await expect(
      prisma!.patient.create({ data: { clinicId, name: 'مريض مكرر', phone: '01000000082', fileNo: 1 } }),
    ).rejects.toThrow();
  });

  itDb('assigns a number to a patient created without one, and keeps the existing one', async () => {
    const bare = await prisma!.patient.create({ data: { clinicId, name: 'مريض بلا رقم', phone: '01000000083' } });
    const assigned = await assignFileNo(clinicId, bare.id);
    expect(assigned).toBe(2);
    const stored = await prisma!.patient.findUnique({ where: { id: bare.id } });
    expect(stored!.fileNo).toBe(2);
    // asking again does not move the number
    expect(await assignFileNo(clinicId, bare.id)).toBe(2);
  });

  itDb('prints as plain digits and never as an id fragment', async () => {
    expect(formatFileNo(7)).toBe('7');
    expect(formatFileNo(null)).toBe('—');
  });
});
