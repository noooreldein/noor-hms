#!/usr/bin/env node
/**
 * Refuse a commit that deletes tracked files by accident.
 *
 * `node scripts/edition.mjs prepare lab|clinic` removes the other edition's files from the working
 * tree so the build cannot include them. Those removals are tracked-file deletions, and they sit in
 * the tree at the start of every session: one `git add -A` commits the clinic edition's pharmacy,
 * prescriptions, visits and vitals files out of the branch. It has nearly happened twice.
 *
 * This is the guard, installed as the pre-commit hook by `npm run hooks:install`. It refuses any
 * staged deletion of a tracked file unless EDITION_PRUNE=1 is set, because deleting a file on purpose
 * is rare and should be said out loud in the environment that does it.
 */
import { execFileSync } from 'node:child_process';

if (process.env.EDITION_PRUNE === '1') process.exit(0);

const staged = execFileSync('git', ['diff', '--cached', '--name-status', '--diff-filter=D'], { encoding: 'utf8' })
  .split('\n')
  .map(l => l.trim())
  .filter(Boolean)
  .map(l => l.split('\t').slice(1).join('\t'));

if (staged.length) {
  console.error('');
  console.error('Refusing this commit: it deletes ' + staged.length + ' tracked file(s).');
  for (const f of staged.slice(0, 20)) console.error('  - ' + f);
  if (staged.length > 20) console.error('  … and ' + (staged.length - 20) + ' more');
  console.error('');
  console.error('If an edition prepare removed them, they are not yours to commit: `git restore --staged .`');
  console.error('and stage the files you changed by path. If the deletion is intended, commit with');
  console.error('EDITION_PRUNE=1 git commit …');
  console.error('');
  process.exit(1);
}
