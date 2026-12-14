/**
 * One vocabulary for a patient's sex, and one label per surface.
 *
 * The clinic held three. The national-ID parser wrote `MALE`/`FEMALE`, the demo seed
 * wrote `M`/`F`, and both forms wrote the Arabic word — so one column under an Arabic
 * header printed «M» on some rows, «MALE» on others and «ذكر» on the ones entered by
 * hand. Each spelling was correct where it was written; the defect only exists when
 * you look at the column, which is why no author saw it.
 *
 * The stored value is `M` or `F`. Everything a person reads goes through
 * `genderLabel`, so a new screen cannot invent a fourth spelling, and a form offers
 * the two Arabic words while sending the stored value.
 */

export type Gender = 'M' | 'F';

export const GENDER_OPTIONS: { value: Gender; label: string }[] = [
  { value: 'M', label: 'ذكر' },
  { value: 'F', label: 'أنثى' },
];

/** Whatever a form, an import or the national-ID parser hands over → the stored value. */
export function normalizeGender(input: unknown): Gender | null {
  if (input == null) return null;
  const v = String(input).trim().toUpperCase();
  if (!v) return null;
  if (v === 'M' || v === 'MALE' || v === 'ذكر') return 'M';
  // «انثى» without the hamza is what a keyboard without it produces, and the ID
  // parser's value is the one a clinic types by hand
  if (v === 'F' || v === 'FEMALE' || v === 'أنثى' || v === 'انثى') return 'F';
  return null;
}

/** The word a person reads. Empty or unrecognised is a dash, never the raw code. */
export function genderLabel(input: unknown): string {
  const g = normalizeGender(input);
  return g === 'M' ? 'ذكر' : g === 'F' ? 'أنثى' : '—';
}
