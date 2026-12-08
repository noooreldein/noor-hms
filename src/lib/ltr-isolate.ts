/**
 * Keep a left-to-right run whole inside Arabic text.
 *
 * A number with its own separators ("2026-12-07", "010-1234-5678", "250.00") and
 * a Latin phrase ("Paracetamol 500 mg") are single left-to-right units. The
 * bidi algorithm treats a hyphen as a separator and can split them, so each unit
 * is wrapped in an explicit LTR isolate (U+2066 … U+2069). A browser and the PDF
 * shaper both honour that; nothing else is needed on screen, because the browser
 * does the reordering itself.
 *
 * No dependencies on purpose: the dashboard imports this into the client bundle.
 */
const LRI = '\u2066';
const PDI = '\u2069';

const LTR_TOKEN = /^[A-Za-z0-9][A-Za-z0-9\/\-.:_,%]*/;
const hasLetter = (text: string) => /[A-Za-z]/.test(text);

export function isolateLtrRuns(text: string): string {
  const chars = [...String(text ?? '')];
  const out: string[] = [];
  let i = 0;
  while (i < chars.length) {
    const rest = chars.slice(i).join('');
    const match = LTR_TOKEN.exec(rest);
    if (!match) { out.push(chars[i]); i++; continue; }

    let unit = match[0];
    let consumed = [...unit].length;
    // What follows stays inside the unit while it would otherwise be reordered
    // around the number: any Latin word ("500 mg", "38.5 °C"), and, once the
    // unit already has a letter in it, the rest of a Latin phrase
    // ("acute pharyngitis"). An Arabic word after a bare number ends it.
    for (;;) {
      const tail = chars.slice(i + consumed).join('');
      const spaced = /^[ \u00A0]([A-Za-z0-9][A-Za-z0-9\/\-.:_,%]*)/.exec(tail);
      if (!spaced) break;
      const next = spaced[1];
      const latinWord = /^[A-Za-z%][A-Za-z%]*$/.test(next);
      if (!latinWord && !hasLetter(unit)) break;
      unit += ` ${next}`;
      consumed += 1 + [...next].length;
    }
    out.push(`${LRI}${unit}${PDI}`);
    i += consumed;
  }
  return out.join('');
}
