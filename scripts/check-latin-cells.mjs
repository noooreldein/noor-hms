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

/** Field names whose values are stored codes rather than words a person reads. */
const ENUM_FIELDS = new Set([
  'status', 'state', 'gender', 'sex', 'kind', 'role', 'type', 'method',
  'priority', 'channel', 'provider', 'senderType', 'paymentMethod', 'stockReason',
  'appointmentStatus', 'invoiceStatus', 'vitalType',
  // not `reason`: in this product a reason is a note a person typed («السبب (اختياري)»),
  // so it is a word already. The stock reason is an enum and is in the list as
  // `stockReason`, which is the field the pharmacy screen reads.
]);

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
console.log('latin cells: every state field goes through a label');
