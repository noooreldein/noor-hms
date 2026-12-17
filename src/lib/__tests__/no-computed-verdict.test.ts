/**
 * The lab carries values; it does not form an opinion about them.
 *
 * The owner's rule, twice and in his own words: «الغي انه يقرر او يحسب», then «ابعد عن
 * قيم التحاليل، انت بتبني نظام ادارة معمل وخلاص». docs/LAB.md records it as «لا رأي
 * للنظام في القيمة». A rule that lives only in a document comes back the first time
 * somebody adds "just a small flag" — so this test holds the absence instead.
 *
 * It fails on three things, anywhere in the lab domain:
 *   1. a name that is a verdict: flagFor, isPanic, deltaExceeded, FLAG_LABEL, LabAlert,
 *      CRITICAL_LOW, CRITICAL_HIGH, and the Arabic labels a screen would print;
 *   2. a comparison of a result value against a range — the arithmetic itself, whatever
 *      it is called;
 *   3. the schema growing a place to store the verdict: a LabAlert model, or a `flag`
 *      field on a result that is not the analyser's own character.
 *
 * The analyser's own flag (`instrumentFlag`) is not a verdict: it is the machine's
 * output carried through faithfully, and it is the one flag the rule keeps.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { QUEUE_ROW_KEYS, queueRow } from '../lab/results';
import { OTHER_PATIENT_REPLY, RESULT_MEANING_REPLY, UNKNOWN_REPLY } from '../lab/assistant';

const ROOT = resolve(process.cwd());
const LAB_DIRS = ['src/lib/lab', 'src/app/api/lab', 'src/components/lab', 'src/app/dashboard/lab'];

/** Every .ts/.tsx file under a directory, recursively. */
function walk(dir: string): string[] {
  const abs = join(ROOT, dir);
  let entries: string[] = [];
  try {
    entries = readdirSync(abs);
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const entry of entries) {
    const full = join(abs, entry);
    if (statSync(full).isDirectory()) out.push(...walk(join(dir, entry)));
    else if (/\.tsx?$/.test(entry)) out.push(join(dir, entry));
  }
  return out;
}

/** The code without its comments: a comment may say the words, code may not. */
function code(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

/**
 * The assistant is the one file allowed to hold the verdict words, and only as input: it has to recognise
 * «طبيعي» to refuse to answer it. What it must never do is print one, so the assertion below runs on the
 * replies it can produce rather than on its keyword list.
 */
const ASSISTANT = 'src/lib/lab/assistant.ts';
const files = LAB_DIRS.flatMap(walk).filter(f => f !== ASSISTANT);

const VERDICT_NAMES = ['flagFor', 'isPanic', 'deltaExceeded', 'FLAG_LABEL', 'LabAlert', 'CRITICAL_LOW', 'CRITICAL_HIGH'];

/**
 * The labels a screen would print for a verdict. «المدى الطبيعي» — the reference range — is not one of
 * them: the range is what the lab configured and what the report prints beside the number, and the rule
 * keeps it. A verdict word standing on its own is what must not exist.
 */
const VERDICT_LABELS = [/(?<!ال)طبيعي/, /(?<!ال)مرتفع/, /(?<!ال)منخفض/];

/** A value compared to a range, in either direction, however the variables are named. */
const COMPARISONS = [
  /value(?:Numeric)?\s*(?:<=|>=|<|>)\s*[^;\n]*\b(?:low|high|criticalLow|criticalHigh)\b/i,
  /\b(?:low|high|criticalLow|criticalHigh)\b\s*(?:<=|>=|<|>)\s*[^;\n]*value(?:Numeric)?/i,
  /\brange\s*\.\s*(?:low|high|criticalLow|criticalHigh)\s*(?:<=|>=|<|>)/i,
  /(?:<=|>=|<|>)\s*r(?:ange)?\s*\.\s*(?:low|high|criticalLow|criticalHigh)/i,
];

describe('the lab does not compute a verdict', () => {
  it('has lab domain files to scan', () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it('names no verdict anywhere in the lab domain', () => {
    const found: string[] = [];
    for (const file of files) {
      const text = code(file);
      for (const name of VERDICT_NAMES) {
        if (text.includes(name)) found.push(`${relative(ROOT, join(ROOT, file))}: ${name}`);
      }
      for (const re of VERDICT_LABELS) {
        const hit = text.match(re);
        if (hit) found.push(`${relative(ROOT, join(ROOT, file))}: ${hit[0]}`);
      }
    }
    expect(found).toEqual([]);
  });

  it('compares no value against a range', () => {
    const found: string[] = [];
    for (const file of files) {
      const lines = code(file).split('\n');
      lines.forEach((line, i) => {
        for (const re of COMPARISONS) {
          if (re.test(line)) found.push(`${file}:${i + 1}: ${line.trim()}`);
        }
      });
    }
    expect(found).toEqual([]);
  });

  it('keeps the analyser\'s own flag, and only that one', () => {
    const schema = readFileSync(join(ROOT, 'prisma/schema.prisma'), 'utf8');
    expect(schema).not.toMatch(/^model LabAlert\b/m);
    // the one flag a result may store is the machine's character, carried verbatim
    const resultModel = schema.slice(schema.indexOf('model LabResult {')).split('\n');
    const closeAt = resultModel.findIndex((line, i) => i > 0 && line.trim() === '}');
    const resultBody = resultModel.slice(0, closeAt).join('\n');
    const flagFields = resultBody.split('\n')
      .filter(l => /^\s+\w*[Ff]lag\w*\s/.test(l))
      .map(l => l.trim().split(/\s+/)[0]);
    expect(flagFields).toEqual(['instrumentFlag']);
  });
  /**
   * The wall beside the net.
   *
   * A name scan catches an obvious reintroduction and misses a determined one: the same comparison under
   * a name the list has never heard of passes every check above. So the payload the lab hands a screen is
   * pinned to an exact set of keys — none of which can only be produced by comparing a value to a range.
   * A new key fails this test, and the person who added it has to say what it is.
   */
  it('hands a screen exactly these keys and no others', () => {
    const row = queueRow({
      id: 'r1',
      patient: { name: 'مريض' },
      orderLine: { test: { nameAr: 'تحليل', section: 'CHEMISTRY' }, order: { priority: 'ROUTINE' } },
      valueNumeric: 4.2,
      valueText: null,
      unit: 'mg/dL',
      enteredById: 'u1',
      rangeLow: 1,
      rangeHigh: 5,
      enteredAt: new Date('2026-12-17T08:00:00Z'),
    }, { entererName: 'د. هدى', meId: 'u2', now: new Date('2026-12-17T09:00:00Z') });
    expect(Object.keys(row).sort()).toEqual([...QUEUE_ROW_KEYS].sort());
    // and nothing in the payload is a judgement: the value travels as text, the range as numbers
    expect(row.value).toBe('4.2');
    expect(row).not.toHaveProperty('flag');
    expect(row).not.toHaveProperty('status');
    expect(row).not.toHaveProperty('abnormal');
  });
  /**
   * The assistant may recognise a verdict word to refuse it; it may never print one. This is the assertion
   * that keeps that true as its wording changes.
   */
  it('the assistant prints no verdict, only a refusal', () => {
    for (const reply of [RESULT_MEANING_REPLY, OTHER_PATIENT_REPLY, UNKNOWN_REPLY]) {
      for (const re of VERDICT_LABELS) expect(reply).not.toMatch(re);
      expect(reply).not.toMatch(/\b(NORMAL|LOW|HIGH|CRITICAL)\b/);
    }
    // and the refusal says who does answer, rather than leaving the patient with nothing
    expect(RESULT_MEANING_REPLY).toContain('الطبيب');
  });
});
