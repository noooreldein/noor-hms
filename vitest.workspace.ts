import { defineWorkspace } from 'vitest/config';
import path from 'path';

/**
 * Two projects, because the tests are two different things.
 *
 * The database tests share one Postgres. Run in parallel they deadlock on each other's
 * rows — a real 40P01 in pharmacy-db, and a money-audit drift that was another file's
 * invoice in flight — and a suite that goes red on a commit which changed a fixtures
 * script teaches everyone to ignore it. They run one file at a time.
 *
 * Everything else keeps its parallelism: it has no shared state, and it is the part that
 * is fast for a reason.
 */
const shared = {
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  // the app uses React's automatic JSX runtime; a screen test that renders a component
  // in node needs the same transform
  esbuild: { jsx: 'automatic' as const },
};

/**
 * The clinic edition's own tests.
 *
 * The lab edition does not carry the clinical or pharmacy modules at all — they were
 * moved out of `src/` in the edition split — so their test files fail to import there.
 * A suite that cannot import is not a failure of the lab: it is a test for code this
 * edition does not ship. They run where the code runs.
 */
const IS_LAB = process.env.NEXT_PUBLIC_EDITION === 'lab';
const CLINIC_ONLY_TESTS = [
  '**/clinical-visits.test.ts',
  '**/clinical-visits-screen.test.ts',
  '**/vitals.test.ts',
  '**/pharmacy.test.ts',
  '**/pharmacy-db.test.ts',
];

const DB_TESTS = [
  'src/lib/__tests__/appointment-overlap.test.ts',
  'src/lib/__tests__/credit-note-number.test.ts',
  'src/lib/__tests__/credit-notes-db.test.ts',
  'src/lib/__tests__/doctor-share-credit.test.ts',
  'src/lib/__tests__/lab-alerts-db.test.ts',
  'src/lib/__tests__/lab-flow-db.test.ts',
  'src/lib/__tests__/money-audit-db.test.ts',
  'src/lib/__tests__/money-db.test.ts',
  'src/lib/__tests__/payout-overlap-db.test.ts',
  'src/lib/__tests__/pharmacy-db.test.ts',
  'src/lib/__tests__/rls-deny-all.test.ts',
  'src/lib/__tests__/whatsapp-db.test.ts',
  'src/lib/__tests__/whatsapp-session-db.test.ts',
];

// held in variables, not written inline: vitest 2 honours `fileParallelism` per project at
// runtime but its ProjectConfig type does not list it, and a fresh object literal in the
// array is excess-property checked
const unitTest = {
  name: 'unit',
  environment: 'node',
  include: ['src/**/*.test.ts'],
  exclude: ['**/node_modules/**', ...DB_TESTS, ...(IS_LAB ? CLINIC_ONLY_TESTS : [])],
  setupFiles: ['src/lib/__tests__/db-gate.ts'],
};

const dbTest = {
  name: 'db',
  environment: 'node',
  include: DB_TESTS,
  exclude: IS_LAB ? CLINIC_ONLY_TESTS : [],
  setupFiles: ['src/lib/__tests__/db-gate.ts'],
  // One database, one file at a time.
  //
  // `fileParallelism: false` here was silently ignored — vitest 2 does not list it on a
  // project config and does not apply it either, which is why the deadlock survived the
  // first fix: the RLS test's `ALTER TABLE … ENABLE ROW LEVEL SECURITY` over every table
  // (an AccessExclusiveLock per table) ran while a dispense INSERT held a RowShareLock.
  // A single fork is what actually serialises the files.
  pool: 'forks' as const,
  poolOptions: { forks: { singleFork: true } },
  fileParallelism: false,
};

export default defineWorkspace([
  { ...shared, test: unitTest },
  { ...shared, test: dbTest },
]);
