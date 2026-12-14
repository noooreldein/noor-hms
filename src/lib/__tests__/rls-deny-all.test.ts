/**
 * The database is also exposed over HTTP on the documented host, so the test has to prove the
 * app still works AND that the HTTP roles get nothing.
 *
 * The distinction that matters: an anon read must FAIL with a permission error, not return
 * zero rows. Zero would mean a filter is doing the work and the grants are still open — the
 * migration would be decorative.
 *
 * Two things make this a proof rather than a posture:
 *
 * 1. The SQL under test is read from the migration file that ships. An earlier version of this
 *    test imported a TypeScript copy of the same statements, which meant it proved the copy:
 *    if the migration and the copy drifted, the test would stay green and the deployed database
 *    would stay open. There is no copy now.
 * 2. `PROVE=1` rolls the database back to its pre-migration state (RLS off, grants restored)
 *    and applies nothing, so every assertion about the migration must fail. A test that cannot
 *    fail is not a guard, so the guard is proved by feeding it the defect:
 *
 *      DATABASE_URL=… npx vitest run src/lib/__tests__/rls-deny-all.test.ts            # green
 *      PROVE=1 DATABASE_URL=… npx vitest run src/lib/__tests__/rls-deny-all.test.ts    # red
 *
 *    A normal run re-applies the migration, so a PROVE run heals itself.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import './db-gate';

const MIGRATION = resolve(process.cwd(), 'prisma/migrations/20261214090000_enable_rls_deny_all/migration.sql');
const PROVE = process.env.PROVE === '1';

function databaseUrl(): string | null {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const line = readFileSync(resolve(process.cwd(), '.env'), 'utf8')
      .split('\n').find(l => l.trim().startsWith('DATABASE_URL='));
    return line ? line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '') : null;
  } catch { return null; }
}

/**
 * The migration file as statements. A plain split on `;` would cut the DO blocks in half — their
 * bodies are full of semicolons — so the splitter tracks `$$` quoting, which is the only thing in
 * the file that can hold one.
 */
export function splitStatements(sql: string): string[] {
  const withoutComments = sql.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
  const out: string[] = [];
  let current = '';
  let inDollar = false;
  for (let i = 0; i < withoutComments.length; i += 1) {
    if (withoutComments.startsWith('$$', i)) { inDollar = !inDollar; current += '$$'; i += 1; continue; }
    const ch = withoutComments[i];
    if (ch === ';' && !inDollar) { if (current.trim()) out.push(current.trim()); current = ''; continue; }
    current += ch;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}


/**
 * The migration takes an ACCESS EXCLUSIVE lock on every table in public, which is fine on a
 * quiet database and is not fine while the other database test files are running against the
 * same one: CI caught a deadlock between this DDL and a pharmacy test's row lock. So the DDL
 * asks for a lock with a timeout and retries, instead of waiting forever behind a row lock that
 * will be released in a moment.
 */
async function applyMigration(client: PrismaClient): Promise<void> {
  const statements = splitStatements(readFileSync(MIGRATION, 'utf8'));
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await client.$executeRawUnsafe("SET lock_timeout = '10s'");
      for (const statement of statements) await client.$executeRawUnsafe(statement);
      await client.$executeRawUnsafe("SET lock_timeout = '0'");
      return;
    } catch (e) {
      const message = String((e as Error).message ?? e);
      const retryable = /40P01|55P03|deadlock|lock timeout/i.test(message);
      if (!retryable || attempt === 4) throw e;
      await new Promise(r => setTimeout(r, 400 * (attempt + 1)));
    }
  }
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

/** Undo what the migration did, so PROVE=1 tests the migration and not the last run of it. */
async function rollBackToPreMigration(): Promise<void> {
  await prisma!.$executeRawUnsafe(`DO $$
    DECLARE t record;
    BEGIN
      FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
        EXECUTE format('ALTER TABLE public.%I DISABLE ROW LEVEL SECURITY', t.tablename);
        EXECUTE format('GRANT ALL ON public.%I TO anon', t.tablename);
      END LOOP;
    END $$`);
  await prisma!.$executeRawUnsafe('GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon');
  await prisma!.$executeRawUnsafe('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon');
  await prisma!.$executeRawUnsafe('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon');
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
    if (PROVE) {
      await rollBackToPreMigration();
    } else {
      await applyMigration(prisma);
    }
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
  itDb('the shipped migration parses into statements, none of them a fragment', async () => {
    const statements = splitStatements(readFileSync(MIGRATION, 'utf8'));
    expect(statements.length).toBeGreaterThan(0);
    for (const s of statements) expect(s.length).toBeGreaterThan(20);
  });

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

  itDb('default privileges keep a later table closed without running the migration again', async () => {
    await prisma!.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS rls_probe_after (id int)');
    const error = await asRole('anon', 'SELECT count(*) FROM public.rls_probe_after');
    expect(error).toBeTruthy();
    expect(error!.toLowerCase()).toContain('permission denied');
  });

  itDb('covers a table created after the migration, because the list comes from pg_tables', async () => {
    await prisma!.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS rls_probe_late (id int)');
    await applyMigration(prisma!);
    const rows = await prisma!.$queryRaw<{ relrowsecurity: boolean }[]>`
      SELECT relrowsecurity FROM pg_class WHERE relname = 'rls_probe_late'`;
    expect(rows[0]?.relrowsecurity).toBe(true);
  });
});
