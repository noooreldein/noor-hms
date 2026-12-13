/**
 * A green test run has to mean the database rules actually ran.
 *
 * The database tests skip themselves when no DATABASE_URL is reachable, which
 * kept the suite green while the rules that matter — stock cannot go negative,
 * a dispense is all or nothing, two tills cannot take the last box, a slot
 * cannot be booked twice — were never exercised. A skip is only honest when
 * somebody asked for one, so this makes the missing database a failure with the
 * way out spelled out. Set ALLOW_TESTS_WITHOUT_DB=1 to run the rest on purpose.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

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

if (process.env.ALLOW_TESTS_WITHOUT_DB !== '1' && !databaseUrl()) {
  throw new Error(
    'DATABASE_URL is not set, so the database tests would skip and the run would still be green.\n' +
    'Point DATABASE_URL at a scratch database (see scripts/verify.sh), or set ALLOW_TESTS_WITHOUT_DB=1\n' +
    'to run the unit tests alone and skip the rules that need Postgres.',
  );
}
