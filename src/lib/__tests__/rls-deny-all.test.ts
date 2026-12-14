/**
 * The database is also exposed over HTTP on the documented host, so the test has to prove the
 * app still works AND that the HTTP roles get nothing.
 *
 * The distinction that matters: an anon read must FAIL with a permission error, not return
 * zero rows. Zero would mean a filter is doing the work and the grants are still open — the
 * migration would be decorative. That is the same lesson as the surface audit and the payer
 * statement: prove the mechanism, not the appearance.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyDenyAllRls } from '../rls';
import './db-gate';

function databaseUrl(): string | null {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const line = readFileSync(resolve(process.cwd(), '.env'), 'utf8')
      .split('\n').find(l => l.trim().startsWith('DATABASE_URL='));
    return line ? line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '') : null;
  } catch { return null; }
}

const url = databaseUrl();
const prisma = url ? new PrismaClient({ datasources: { db: { url } } }) : null;
let ready = false;
let clinicId = '';

const itDb = (name: string, fn: () => Promise<void>) =>
  it(name, async ctx => { if (!ready) return ctx.skip(); await fn(); });

/** Run a query as a role, and report the error instead of throwing. */
async function asRole(role: string, sql: string): Promise<string | null> {
  return prisma!.$transaction(async tx => {
    await tx.$executeRawUnsafe(`SET LOCAL ROLE ${role}`);
    try {
      await tx.$queryRawUnsafe(sql);
      return null;
    } catch (e) {
      return String((e as Error).message ?? e);
    }
  });
}

beforeAll(async () => {
  if (!prisma) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    // the local database has neither role; Supabase has both. The migration is a no-op without
    // them, so the test creates them the way a hosted project would have them.
    await prisma.$executeRawUnsafe(
      `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
              IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF; END $$;`,
    );
    // Supabase grants USAGE on public to both roles, so the test does too: without it the
    // failure would be «schema does not exist» and the test would be proving the wrong thing
    await prisma.$executeRawUnsafe('GRANT USAGE ON SCHEMA public TO anon, authenticated');
    const rows = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM information_schema.tables WHERE table_name = 'Patient'`;
    if (Number(rows[0]?.n ?? 0) === 0) return;
    const clinic = await prisma.clinic.create({ data: { name: `rls-test-${Date.now()}` } });
    clinicId = clinic.id;
    await prisma.patient.create({ data: { clinicId, name: 'مريض اختبار', phone: '01000000003' } });
    ready = true;
  } catch { ready = false; }
});

afterAll(async () => {
  if (!prisma) return;
  await prisma.$executeRawUnsafe('DROP TABLE IF EXISTS rls_probe_late');
  await prisma.$executeRawUnsafe('DROP TABLE IF EXISTS rls_probe_after');
  if (ready && clinicId) await prisma.clinic.delete({ where: { id: clinicId } }).catch(() => {});
  await prisma.$disconnect();
});

describe('deny-all RLS', () => {
  itDb('has RLS enabled on the tables that existed when the migration ran', async () => {
    const rows = await prisma!.$queryRaw<{ relname: string; relrowsecurity: boolean }[]>`
      SELECT relname, relrowsecurity FROM pg_class
      WHERE relname IN ('Patient', 'Invoice', 'Payment', 'VisitNote') AND relkind = 'r'`;
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.relrowsecurity).toBe(true);
  });

  itDb('refuses anon with a permission error, not an empty result', async () => {
    const error = await asRole('anon', 'SELECT count(*) FROM public."Patient"');
    expect(error).toBeTruthy();
    expect(error!.toLowerCase()).toContain('permission denied');
  });

  itDb('still lets the owner read, so the app is unaffected', async () => {
    const count = await prisma!.patient.count({ where: { clinicId } });
    expect(count).toBe(1);
  });

  itDb('covers a table created after the migration, because the list comes from pg_tables', async () => {
    await prisma!.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS rls_probe_late (id int)');
    await applyDenyAllRls(prisma!);
    const rows = await prisma!.$queryRaw<{ relrowsecurity: boolean }[]>`
      SELECT relrowsecurity FROM pg_class WHERE relname = 'rls_probe_late'`;
    expect(rows[0]?.relrowsecurity).toBe(true);
  });

  itDb('default privileges keep a later table closed without running the migration again', async () => {
    await prisma!.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS rls_probe_after (id int)');
    const error = await asRole('anon', 'SELECT count(*) FROM public.rls_probe_after');
    expect(error).toBeTruthy();
    expect(error!.toLowerCase()).toContain('permission denied');
  });
});
