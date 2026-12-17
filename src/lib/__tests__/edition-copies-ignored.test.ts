/**
 * Every edition copy the prepare step makes must be ignored by git.
 *
 * The clinic edition's exclusive files live in `src/editions/<edition>/src/` and the prepare step
 * copies them into place, so the copy is build output and must never be committed. The first version
 * of that ignore list was written from the file names and matched nothing: gitignore reads `[id]` in a
 * path as a character class, so `src/app/api/patients/[id]/visits/route.ts` was not ignored at all and
 * a prepare left untracked directories behind. This test is that mistake, made impossible to repeat:
 * it asks git itself whether each copy location is ignored, with `git check-ignore --no-index`, which
 * needs neither a prepare nor a second node_modules.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(process.cwd());
const EDITIONS = join(ROOT, 'src/editions');

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) files(full, out);
    else if (name.endsWith('.ts') || name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

const copies: string[] = [];
for (const edition of readdirSync(EDITIONS)) {
  const root = join(EDITIONS, edition, 'src');
  try { statSync(root); } catch { continue; }
  for (const f of files(root)) copies.push('src/' + relative(root, f).split('\\').join('/'));
}

const ignored = (p: string) => {
  try {
    execFileSync('git', ['check-ignore', '--no-index', '-q', p], { cwd: ROOT });
    return true;
  } catch {
    return false;
  }
};

describe('the edition copies are build output', () => {
  it('found the edition files', () => {
    expect(copies.length).toBeGreaterThan(20);
  });

  it('git ignores every copy location', () => {
    const leaked = copies.filter(p => !ignored(p));
    expect(leaked, `these would be committed by a prepare:\n${leaked.join('\n')}`).toEqual([]);
  });

  it('the copies themselves are not tracked', () => {
    const tracked = execFileSync('git', ['ls-files', ...copies], { cwd: ROOT, encoding: 'utf8' })
      .split('\n').filter(Boolean);
    expect(tracked, `tracked copies belong in src/editions:\n${tracked.join('\n')}`).toEqual([]);
  });
});
