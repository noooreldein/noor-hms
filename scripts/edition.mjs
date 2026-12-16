#!/usr/bin/env node
/**
 * Prepare the working tree for one edition of the product.
 *
 *   node scripts/edition.mjs prepare clinic
 *   node scripts/edition.mjs prepare lab
 *
 * Two things change per edition, and nothing else in the repo forks:
 *
 * 1. The database schema. `prisma/schema.prisma` is the clinic schema and stays
 *    the source of truth. An edition that does not have a module gets a schema
 *    with that module's models and enums removed (and the relation fields that
 *    pointed at them), written to `prisma-<edition>/schema.prisma`, next to its
 *    own migrations folder. The lab edition therefore has no Medicine,
 *    StockMovement, Dispense or DispenseLine table to migrate, not a table it
 *    merely ignores.
 *
 * 2. The files that only one edition has. They live in
 *    `src/editions/<edition>/src/...` — the path under `src/` mirrors where the
 *    file lands — and are copied into place. Copies are recorded in
 *    `.edition-state.json` and deleted before the next prepare, so switching
 *    editions never leaves a pharmacy route behind in a lab build. The copies
 *    are gitignored: the source of truth is the edition folder.
 *
 * The lab baseline migration is generated from the lab schema on every prepare
 * while no lab installation exists. The day one does, freeze it: commit the SQL
 * and stop regenerating, or a fresh install would migrate to a newer schema
 * than the one running.
 */
import { cp, mkdir, readFile, rm, writeFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const EDITIONS = path.join(ROOT, 'editions.json');
const STATE = path.join(ROOT, '.edition-state.json');

const run = (command, args) =>
  execFileSync(command, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }).toString();

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

/** Every file under `dir`, as paths relative to it. */
async function walk(dir, prefix = '') {
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const out = [];
  for (const entry of entries) {
    const rel = path.join(prefix, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(path.join(dir, entry.name), rel)));
    else out.push(rel);
  }
  return out;
}

/**
 * Remove whole `model X { ... }` / `enum X { ... }` blocks and every field that
 * referred to them, leaving a schema Prisma accepts on its own.
 */
function stripSchema(source, { models, enums }) {
  const blocks = [];
  for (const kind of ['model', 'enum']) {
    const dropped = kind === 'model' ? models : enums;
    for (const name of dropped) {
      const pattern = new RegExp(`^${kind} ${name} \\{[\\s\\S]*?^\\}`, 'm');
      const match = source.match(pattern);
      if (!match) throw new Error(`schema: no ${kind} ${name} to remove`);
      blocks.push(match[0]);
      source = source.replace(pattern, `// [${kind} ${name} removed in this edition]\n`);
    }
  }

  const droppedTypes = [...models, ...enums];
  const lines = source.split('\n');
  const kept = lines.filter(line => {
    const field = line.match(/^\s+([A-Za-z_][A-Za-z0-9_]*)\s+([A-Za-z_][A-Za-z0-9_]*)(\[\])?(\?)?/);
    if (!field) return true;
    return !droppedTypes.includes(field[2]);
  });
  return kept.join('\n').replace(/\n{3,}/g, '\n\n');
}

async function prepare(editionName) {
  const editions = await readJson(EDITIONS, null);
  if (!editions) throw new Error('editions.json is missing');
  const edition = editions[editionName];
  if (!edition) throw new Error(`unknown edition "${editionName}" (have: ${Object.keys(editions).join(', ')})`);

  // 1. undo the previous prepare
  const previous = await readJson(STATE, { files: [] });
  for (const file of previous.files ?? []) await rm(path.join(ROOT, file), { force: true });

  // 2. materialise this edition's files
  const sourceDir = path.join(ROOT, 'src', 'editions', editionName, 'src');
  const files = await walk(sourceDir);
  for (const rel of files) {
    const target = path.join('src', rel);
    await mkdir(path.dirname(path.join(ROOT, target)), { recursive: true });
    await cp(path.join(sourceDir, rel), path.join(ROOT, target));
  }
  await writeFile(STATE, JSON.stringify({ edition: editionName, files: files.map(rel => path.join('src', rel)) }, null, 2));

  // 3. the schema for this edition
  const base = await readFile(path.join(ROOT, 'prisma', 'schema.prisma'), 'utf8');
  const stripped = edition.prisma?.models?.length || edition.prisma?.enums?.length
    ? stripSchema(base, { models: edition.prisma.models ?? [], enums: edition.prisma.enums ?? [] })
    : base;

  if (stripped !== base) {
    const schemaDir = path.join(ROOT, `prisma-${editionName}`);
    await mkdir(path.join(schemaDir, 'migrations'), { recursive: true });
    const schemaPath = path.join(schemaDir, 'schema.prisma');
    await writeFile(schemaPath, stripped);

    // a baseline for a product with no installations yet: regenerate on every
    // prepare so it can never drift from the schema
    const generated = run('npx', ['prisma', 'migrate', 'diff', '--from-empty', '--to-schema-datamodel', schemaPath, '--script']);

    // Prisma can only generate what it can model. The extensions, the exclusion
    // constraint and the partial index live in PostgreSQL, and the deny-all RLS
    // policy is a file the clinic's database test reads too — one copy, used by
    // both editions.
    const extras = await readFile(path.join(ROOT, 'prisma', 'lab-baseline-extra.sql'), 'utf8');
    const rls = await readFile(
      path.join(ROOT, 'prisma', 'migrations', '20261214090000_enable_rls_deny_all', 'migration.sql'),
      'utf8',
    );
    const extensions =
      '-- extensions the schema needs before any index that uses them\n' +
      'CREATE EXTENSION IF NOT EXISTS btree_gist;\n' +
      'CREATE EXTENSION IF NOT EXISTS pg_trgm;\n\n';

    const baseline = path.join(schemaDir, 'migrations', '00000000000000_lab_baseline', 'migration.sql');
    await mkdir(path.dirname(baseline), { recursive: true });
    await writeFile(baseline, [extensions, generated, '\n', extras, '\n', rls].join(''));
    await writeFile(path.join(schemaDir, 'migrations', 'migration_lock.toml'), 'provider = "postgresql"\n');
  }

  // The Prisma client must match the schema this edition builds against: a lab
  // build whose client still knew about Medicine would compile a call to a
  // table that is not there.
  const clientSchema = stripped !== base ? path.join(`prisma-${editionName}`, 'schema.prisma') : path.join('prisma', 'schema.prisma');
  run('npx', ['prisma', 'generate', '--schema', clientSchema]);

  console.log(`prepared "${editionName}": ${files.length} file(s) in place` +
    (stripped !== base ? `, schema at prisma-${editionName}/schema.prisma with ${(edition.prisma.models ?? []).length} model(s) removed` : ', schema unchanged'));
}

const [command, argument] = process.argv.slice(2);
// `prepare lab`, or `prepare` with NEXT_PUBLIC_EDITION set — the build scripts
// call it with no argument, so the edition env is what decides.
const editionName = argument || process.env.NOOR_EDITION || process.env.NEXT_PUBLIC_EDITION || 'clinic';
if (command !== 'prepare') {
  console.error('usage: node scripts/edition.mjs prepare [clinic|lab]');
  process.exit(2);
}
prepare(editionName).catch(error => {
  console.error(`edition prepare failed: ${error.message}`);
  process.exit(1);
});
