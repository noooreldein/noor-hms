/**
 * One register: every user-facing string is Modern Standard Arabic.
 *
 * The owner's decision, in his words: «من الرسالة دي، كل سلسلة جديدة بالفصحى» — from that message on,
 * every new string is MSA, on screens, pills, empty states, error messages and every printed page. The
 * patient portal was written in MSA from the start so it never needs sweeping.
 *
 * Colloquial Egyptian markers are what this catches. They are matched as whole words, not substrings:
 * «كمان» inside a name is not the same word as the marker, and a test that flags a proper name teaches
 * people to ignore it.
 *
 * Run one of the sweep covers the screens. The printed strings come in run two, with the same list.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = resolve(process.cwd(), 'src');
const BASELINE = resolve(process.cwd(), 'src/lib/__tests__/msa-baseline.json');

/** Colloquial markers, each with the MSA it stands in for — the message says what to write instead. */
const MARKERS: { word: string; instead: string }[] = [
  { word: 'مش', instead: 'ليس / غير' },
  { word: 'لسه', instead: 'بعد / لم … بعد' },
  { word: 'مفيش', instead: 'لا يوجد' },
  { word: 'اللي', instead: 'الذي / التي' },
  { word: 'بتظهر', instead: 'تظهر' },
  { word: 'بيقرا', instead: 'يقرأ' },
  { word: 'ميقفلش', instead: 'لا يُغلق' },
  { word: 'دلوقتي', instead: 'الآن' },
  { word: 'كده', instead: 'هكذا' },
  { word: 'بيكتب', instead: 'يكتب' },
  { word: 'خليك', instead: 'ابقَ' },
  { word: 'عايز', instead: 'أريد' },
  { word: 'حاجة', instead: 'شيء' },
  { word: 'برضه', instead: 'أيضاً' },
  { word: 'كمان', instead: 'أيضاً' },
  { word: 'جرب تاني', instead: 'أعد المحاولة' },
  { word: 'أهلاً بيك', instead: 'أهلاً بك' },
  { word: 'محتاج', instead: '«… مطلوب» أو فعل أمر: «أدخل…»' },
  { word: 'بتاع', instead: 'الخاص بـ' },
  { word: 'زي ما', instead: 'كما' },
  { word: 'النهاردة', instead: 'اليوم' },
  { word: 'بكرة', instead: 'غداً' },
  { word: 'امبارح', instead: 'أمس' },
  { word: 'عشان', instead: 'لأجل / حتى' },
  { word: 'خلاص', instead: 'انتهى' },
  { word: 'النتايج', instead: 'النتائج' },
  { word: 'التحاليل بتاعت', instead: 'تحاليل' },
];

/**
 * Constructions, not words. A word list catches the instances someone thought to list; the Egyptian
 * passive is a shape, and every verb in it is the same mistake. The owner found «العينة اتسحبت» on a
 * screen while this test was green, which is the failure a word list cannot see.
 */
const PATTERNS: { what: string; instead: string; re: RegExp }[] = [
  // اتـ + verb: the Egyptian passive, where MSA uses تم / جرى / the passive form
  { what: 'Egyptian passive (اتـ…)', instead: 'تم … / جرى … / فُعل', re: new RegExp(`(^|[^${'\\u0621-\\u064A\\u0660-\\u0669\\u0670-\\u06D3'}])ات[\\u0621-\\u064A]{3,}(?![^\\u0621-\\u064A])`) },
  // the demonstratives
  { what: 'Egyptian demonstrative', instead: 'هذا / هذه / هؤلاء', re: /(^|[^ء-ي])(دي|ده|دول|ديه)([^ء-ي]|$)/ },
  // the Egyptian present and future, which MSA writes with its own prefixes
  { what: 'Egyptian present/future prefix', instead: 'the MSA present or سـ', re: /(^|[^ء-ي])(هيفضل|هيفضلوا|هتظهر|هيتنقل|بياخد|بتتحفظ|بتعمل|بيتعمل|عنده|عندها|محتاجين|هيحصل|هيبقى)([^ء-ي]|$)/ },
];

/**
 * Stems, not forms. «مستني» was on the list and «مستنية» was on a screen: an Egyptian marker inflects,
 * and a list of exact forms catches the one somebody happened to write. A stem matches the token it
 * begins, so مستني، مستنية، مستنيين and مش مستنية are one entry.
 */
const STEMS: { stem: string; instead: string }[] = [
  { stem: 'مستني', instead: 'بانتظار / في انتظار' },
  { stem: 'بتاع', instead: 'الخاص بـ' },
  { stem: 'نتايج', instead: 'نتائج' },
  { stem: 'عشان', instead: 'لأجل / حتى' },
  { stem: 'مالهاش', instead: 'ليس لها' },
  { stem: 'هياخد', instead: 'سيأخذ' },
];

function stemHit(line: string): { stem: string; instead: string } | null {
  for (const s of STEMS) {
    if (new RegExp(`(^|[^${AR}])${s.stem}[${AR}]*(?![^${AR}])`).test(line)) return s;
  }
  return null;
}

/** Words that begin with «ات» and are MSA, so the passive rule leaves them alone. */
const AT_ALLOW = ['اترك', 'اتركه', 'اتركها', 'اتركوا', 'اتصال', 'اتصالات', 'اتصل', 'اتصلت', 'اتخاذ', 'اتفاق', 'اتفاقية', 'اتحاد', 'اتجاه', 'اتساع'];

function patternHit(line: string): { what: string; instead: string } | null {
  for (const p of PATTERNS) {
    const m = p.re.exec(line);
    if (!m) continue;
    const token = m[0].replace(/^[^\u0621-\u064A]+/, '').trim();
    if (p.what.startsWith('Egyptian passive') && AT_ALLOW.includes(token)) continue;
    return p;
  }
  return null;
}

// Arabic letters are joined inside a word, so a marker is matched only when it stands alone.
const AR = '\\u0621-\\u064A\\u0660-\\u0669\\u0670-\\u06D3';
const pattern = (w: string) => new RegExp(`(^|[^${AR}])${w.replace(/ /g, '\\s+')}([^${AR}]|$)`);

/**
 * Every edition's source of truth, plus whatever the prepare step copied into src.
 *
 * A copy of an edition file is skipped in favour of its original, so one run covers every edition:
 * the lab run used to be blind to the clinic tree, which is how seventeen Egyptian lines lived under a
 * green register test.
 */
function editionOriginals(): Map<string, string> {
  const map = new Map<string, string>();
  const root = join(SRC, 'editions');
  if (!existsSync(root)) return map;
  for (const edition of readdirSync(root)) {
    const inner = join(root, edition, 'src');
    if (!existsSync(inner)) continue;
    for (const f of files(inner)) map.set(f.replace(inner, ''), f);
  }
  return map;
}

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) files(full, out);
    else if (name.endsWith('.tsx') || name.endsWith('.ts')) out.push(full);
  }
  return out;
}

/** A line with a colloquial marker in a string or in JSX text, excluding tests and comments. */
function offenders(): { where: string; line: string; word: string }[] {
  const out: { where: string; line: string; word: string }[] = [];
  const originals = editionOriginals();
  const all = [...files(SRC), ...originals.values()];
  for (const f of all) {
    if (f.includes('__tests__')) continue;
    // the prepared copy of an edition file is skipped: its original is scanned instead
    if (!f.startsWith(join(SRC, 'editions')) && originals.has(f.replace(SRC, ''))) continue;
    const rel = f.replace(SRC, 'src');
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('*') || trimmed.startsWith('//')) return;
      // one entry per line: a line with two markers is one place to fix
      const word = MARKERS.find(m => pattern(m.word).test(line))?.word;
      if (word) {
        out.push({ where: `${rel}:${i + 1}`, line: trimmed.slice(0, 120), word });
        return;
      }
      const stem = stemHit(line);
      if (stem) {
        out.push({ where: `${rel}:${i + 1}`, line: trimmed.slice(0, 120), word: stem.stem });
        return;
      }
      const hit = patternHit(line);
      if (hit) out.push({ where: `${rel}:${i + 1}`, line: trimmed.slice(0, 120), word: hit.what });
    });
  }
  return out;
}

describe('one register for every screen', () => {
  it('no colloquial marker in a screen string', () => {
    const found = offenders();
    const baseline: string[] = JSON.parse(readFileSync(BASELINE, 'utf8')).sites;
    const added = found.filter(o => !baseline.includes(o.where));
    expect(
      added.map(o => `${o.where}  «${o.word}»  → use ${MARKERS.find(m => m.word === o.word)?.instead ?? STEMS.find(s => s.stem === o.word)?.instead ?? PATTERNS.find(p => p.what === o.word)?.instead}\n    ${o.line}`),
      'these strings are colloquial',
    ).toEqual([]);
    expect(found.length, `the baseline may only shrink: ${found.length} now, ${baseline.length} listed`)
      .toBeLessThanOrEqual(baseline.length);
  });

  it('the marker list covers what the owner named', () => {
    const words = MARKERS.map(m => m.word);
    for (const w of ['مش', 'لسه', 'مفيش', 'اللي', 'دلوقتي', 'كده', 'عايز', 'حاجة']) expect(words).toContain(w);
  });
});
