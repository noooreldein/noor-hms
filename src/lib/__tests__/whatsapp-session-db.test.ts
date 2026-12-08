/**
 * The stored session, against a real database.
 *
 * A linked WhatsApp device is a pile of keys with Buffers in them. If those do
 * not survive the round trip, every restart means the clinic pairs its number
 * again — which is exactly the thing this table exists to prevent.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaSessionStore } from '../whatsapp/session-store';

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
const clinicId = `session-test-${Date.now().toString(36)}`;

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => {
    if (!ready) return ctx.skip();
    await fn();
  });

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    await prisma.whatsAppSession.count();
  } catch {
    return;
  }
  ready = true;
});

afterAll(async () => {
  if (!prisma || !ready) return;
  await prisma.whatsAppSession.deleteMany({ where: { clinicId } });
  await prisma.$disconnect();
});

describe('the stored WhatsApp session', () => {
  itDb('keeps Buffers intact across a restart', async () => {
    const store = new PrismaSessionStore();
    expect(await store.load(clinicId)).toBeNull();

    const noiseKey = Buffer.from('1f2e3d4c5b6a', 'hex');
    const auth = {
      creds: {
        noiseKey: { private: noiseKey, public: noiseKey },
        registrationId: 1234,
        me: { id: '201012345678:1@s.whatsapp.net', name: 'عيادة' },
      } as any,
      keys: { 'pre-key': { 1: { private: noiseKey } } },
    };

    await store.save(clinicId, auth);

    // a new store instance is what a restart looks like
    const reloaded = await new PrismaSessionStore().load(clinicId);
    expect(reloaded).not.toBeNull();
    expect(Buffer.isBuffer(reloaded!.creds.noiseKey.private)).toBe(true);
    expect((reloaded!.creds.noiseKey.private as Buffer).toString('hex')).toBe('1f2e3d4c5b6a');
    expect(reloaded!.creds.registrationId).toBe(1234);
    expect((reloaded!.keys['pre-key'] as any)[1].private).toBeInstanceOf(Buffer);
  });

  itDb('is deleted when the clinic unlinks', async () => {
    const store = new PrismaSessionStore();
    await store.save(clinicId, { creds: { registrationId: 1 } as any, keys: {} });
    expect(await store.load(clinicId)).not.toBeNull();
    await store.clear(clinicId);
    expect(await store.load(clinicId)).toBeNull();
  });
});
