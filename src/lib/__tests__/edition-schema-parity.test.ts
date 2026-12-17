/**
 * An edition's schema is generated from `prisma/schema.prisma`.
 *
 * That makes the schema file the only place a constraint can live and survive:
 * anything written by hand into one migration folder is invisible to the
 * generated baseline of another edition. The file number's unique index was
 * exactly that — present in the clinic migration, absent from the lab baseline —
 * so a lab build had no constraint stopping two patients from being given the
 * same number. The database test caught it; this one catches the regeneration.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(process.cwd());
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');

describe('every edition carries the constraints the clinic schema declares', () => {
  it('the file number is unique per clinic in the schema itself', () => {
    expect(read('prisma/schema.prisma')).toMatch(
      /@@unique\(\[clinicId, fileNo\], map: "Patient_clinicId_fileNo_key"\)/,
    );
  });

  it('the lab baseline creates that index', () => {
    const dir = resolve(root, 'prisma-lab/migrations');
    const sql = readdirSync(dir)
      .filter(d => !d.endsWith('.toml'))
      .map(d => read(`prisma-lab/migrations/${d}/migration.sql`))
      .join('\n');
    expect(sql).toContain('CREATE UNIQUE INDEX "Patient_clinicId_fileNo_key"');
  });

  it('the clinic migrations create it too', () => {
    const dir = resolve(root, 'prisma/migrations');
    const sql = readdirSync(dir)
      .filter(d => !d.endsWith('.toml'))
      .map(d => read(`prisma/migrations/${d}/migration.sql`))
      .join('\n');
    expect(sql).toContain('CREATE UNIQUE INDEX "Patient_clinicId_fileNo_key"');
  });
});
