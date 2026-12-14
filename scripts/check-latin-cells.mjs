#!/usr/bin/env node
/**
 * Fails the build when a screen prints a stored value instead of a word.
 *
 * The clinic's patient list printed «M» and «F» in a column whose header is Arabic,
 * one letter per row, nine rows. Nothing was broken: the row carried `M`, the cell
 * rendered `M`. The same shape put `draft`/`sent`/`approved` in a quotations table in
 * another product the same night. Both were internally consistent, both were checked
 * by their author, and both read as an unfinished Arabic product to anyone who looked
 * at the screen rather than the data.
 *
 * What this checks: a JSX expression in text position that is nothing but a field
 * whose name is a known state word — `{p.gender}`, `{row.status}`, `{inv.state ?? '—'}`
 * — because that renders whatever the database happens to hold.
 *
 * What it deliberately does not check: Latin text in general. An invoice number
 * (INV-2026-0215), a product model (HP 12A) and the brand belong in Latin and stay
 * there; a gate that bans them fails on a real invoice and gets switched off within a
 * week, which is worse than no gate. So the test is the field's name, not the
 * characters in the cell, and the fix is always the same: pass it through a label.
 *
 *   node scripts/check-latin-cells.mjs
 *
 * A line that is genuinely right — a value that is already a word, or one that a
 * human typed — carries `latin-cells-ignore` on the line or the line above.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = 'src';

/**
 * Field names whose values are stored codes rather than words a person reads.
 *
 * The enum-typed half comes from prisma/schema.prisma, not from a list: a list a person
 * maintains is one field behind, which is how the pharmacy screen shipped «M» in a column whose
 * header was Arabic. Any model field whose declared type is an enum in the schema is a stored
 * code by construction, so a new enum field is covered the moment it is added.
 *
 * A name is not a type, so this is a name match: `reason` is an enum on CreditNote and
 * StockMovement and a typed sentence on Appointment and doctor time-off. The enum use is listed,
 * which means the two free-text uses carry `latin-cells-ignore` with their reason. That is the
 * blind spot of this gate: it cannot tell which object a field came from, only what it is called.
 *
 * The rest are fields the schema types as `String` but that hold a code: the schema cannot tell
 * `gender: String?` from `name: String`, so these are named here, each with the reason it is a
 * code and not a word somebody typed.
 */
const STRING_CODE_FIELDS = [
  'gender', 'sex',            // «M» / «F» from the old import, and a select whose values are codes
  'senderType', 'provider',   // whatsapp channel metadata, never printed raw
  'channel', 'method',        // delivery and payment method codes
  'priority',                 // queue priority code
];

function enumFieldNames(schemaPath = 'prisma/schema.prisma') {
  let text;
  try { text = readFileSync(schemaPath, 'utf8'); }
  catch { throw new Error(`${schemaPath} is not readable: the enum half of this check comes from the schema, and an empty list here would make the whole gate pass everything`); }
  const enums = new Set([...text.matchAll(/^enum\s+(\w+)/gm)].map(m => m[1]));
  if (!enums.size) throw new Error(`${schemaPath} declares no enums: refusing to run with an empty set`);
  const fields = new Set();
  for (const m of text.matchAll(/^\s{2,}(\w+)\s+(\w+)(\[\])?\??/gm)) {
    if (enums.has(m[2])) fields.add(m[1]);
  }
  return { fields, enums: enums.size };
}

const { fields: ENUM_TYPED_FIELDS, enums: ENUM_COUNT } = enumFieldNames();
const ENUM_FIELDS = new Set([...ENUM_TYPED_FIELDS, ...STRING_CODE_FIELDS]);

const files = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) { walk(path); continue; }
    if (path.endsWith('.tsx')) files.push(path);
  }
};
walk(ROOT);

const offenders = [];
for (const path of files) {
  const lines = readFileSync(path, 'utf8').split('\n');
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
    if (line.includes('latin-cells-ignore') || (lines[i - 1] ?? '').includes('latin-cells-ignore')) return;

    const commentAt = line.indexOf('//');
    for (const m of line.matchAll(/\{([^{}]+)\}/g)) {
      // inside a template literal (${x}) or after a trailing comment, nothing is printed
      if (m.index > 0 && line[m.index - 1] === '$') continue;
      if (commentAt >= 0 && m.index > commentAt) continue;
      const before = line.slice(0, m.index).trimEnd();
      // not a text position: an attribute (`value={x}`), a call argument
      // (`setUpload({ kind })`), an array or an object. JSX text follows `>` or a word.
      if (/(=|,|\(|\[|:|=>)$/.test(before)) continue;
      let expr = m[1].trim();
      // a fallback is what makes a raw value look deliberate; look past it
      expr = expr.replace(/\s*(\|\||\?\?)\s*(['"`])[^'"`]*\2\s*$/, '').trim();
      if (!/^[A-Za-z_$][\w$]*(\??\.[A-Za-z_$][\w$]*)*$/.test(expr)) continue;
      const field = expr.split('.').pop().replace('?', '');
      if (!ENUM_FIELDS.has(field)) continue;
      offenders.push(`${relative('.', path)}:${i + 1}  {${m[1].trim()}}  — «${field}» is a stored code`);
    }
  });
}

if (offenders.length) {
  console.error('A screen prints a stored value instead of a word:\n');
  for (const o of offenders) console.error('  ' + o);
  console.error(`
${offenders.length} offender(s). The value is right and the screen is wrong: «M» where the
column header is Arabic, «draft» where the row should read «مسودة». Pass the value through
a label — genderLabel() in src/lib/gender.ts, statusBadge() in src/components/ui/Badge.tsx,
or a Record<Enum, string> typed by the enum so a new member cannot be forgotten.
A field that is already a word carries \`latin-cells-ignore\` with the reason.`);
  process.exit(1);
}
console.log(`latin cells: every state field goes through a label (${ENUM_TYPED_FIELDS.size} fields typed by ${ENUM_COUNT} schema enums, ${STRING_CODE_FIELDS.length} string codes named by hand)`);
