#!/usr/bin/env node
/**
 * Say which test failed and what the assertion said, from the run that just happened.
 *
 * A gate that fails once in three runs and cannot name the test is worse than no gate: people learn to
 * re-run it, and then a real failure is invisible. `npm test` writes the whole result to
 * .vitest-report.json (gitignored), so a failure is a diagnosis instead of a memory. This prints it:
 *
 *   npm test || node scripts/last-test-failure.mjs
 *
 * Exit 1 when the last run had a failure, 0 when it did not, 2 when there is no report.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';

const REPORT = process.env.VITEST_REPORT || '.vitest-report.json';

if (!existsSync(REPORT)) {
  console.error(`no ${REPORT} — run npm test first (it writes one on every run)`);
  process.exit(2);
}

const report = JSON.parse(readFileSync(REPORT, 'utf8'));
const when = statSync(REPORT).mtime.toISOString();
const failed = (report.testResults ?? []).flatMap(file =>
  (file.assertionResults ?? [])
    .filter(t => t.status === 'failed')
    .map(t => ({
      file: file.name,
      name: t.fullName || t.title,
      messages: (t.failureMessages ?? []).join('\n'),
    })));

// a suite that failed to load has no assertion results, only a message
const suiteErrors = (report.testResults ?? [])
  .filter(file => file.status === 'failed' && !(file.assertionResults ?? []).length)
  .map(file => ({ file: file.name, name: '(suite failed to load)', messages: file.message ?? '' }));

const all = [...failed, ...suiteErrors];
if (!all.length) {
  console.log(`last run ${when}: no failures (${report.numPassedTests ?? '?'} passed)`);
  process.exit(0);
}

console.log(`last run ${when}: ${all.length} failure(s) of ${report.numTotalTests ?? '?'} tests`);
for (const f of all) {
  console.log(`\nFAIL  ${f.name}`);
  console.log(`      ${f.file}`);
  const lines = f.messages.split('\n').filter(Boolean);
  for (const line of lines.slice(0, 12)) console.log(`      ${line}`);
  if (lines.length > 12) console.log(`      … ${lines.length - 12} more lines`);
}
process.exit(1);
