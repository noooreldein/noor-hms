/**
 * Arabic script to Latin letters, for the English half of a bilingual document.
 *
 * This is not a translation and not a spelling: it is the best a system can do with a
 * name it only holds in Arabic. A lab that wants «Karim» rather than «Kariem» stores the
 * English spelling of the name, and the report prefers it when it exists — this exists so
 * that an English line never carries Arabic script, which reorders the line around it.
 */
const MAP: [RegExp, string][] = [
  [/^\u0627\u0644/, 'Al'], // the article, when a name carries it
  [/\u0627\u0644/g, 'el'],
  [/[\u0623\u0625\u0622]/g, 'A'],
  [/\u0627/g, 'a'],
  [/\u0628/g, 'b'],
  [/\u062a/g, 't'],
  [/\u062b/g, 'th'],
  [/\u062c/g, 'g'],
  [/\u062d/g, 'h'],
  [/\u062e/g, 'kh'],
  [/\u062f/g, 'd'],
  [/\u0630/g, 'dh'],
  [/\u0631/g, 'r'],
  [/\u0632/g, 'z'],
  [/\u0633/g, 's'],
  [/\u0634/g, 'sh'],
  [/\u0635/g, 's'],
  [/\u0636/g, 'd'],
  [/\u0637/g, 't'],
  [/\u0638/g, 'z'],
  [/\u0639/g, ''],
  [/\u063a/g, 'gh'],
  [/\u0641/g, 'f'],
  [/\u0642/g, 'q'],
  [/\u0643/g, 'k'],
  [/\u0644/g, 'l'],
  [/\u0645/g, 'm'],
  [/\u0646/g, 'n'],
  [/\u0647/g, 'h'],
  [/\u0648/g, 'w'],
  [/\u064a/g, 'y'],
  [/\u0649/g, 'a'],
  [/\u0629/g, 'a'],
  [/\u0621/g, ''],
  [/\u0624/g, 'w'],
  [/\u0626/g, 'y'],
  [/[\u064b-\u0652\u0640]/g, ''],
];

/**
 * Common name parts, written the way people write them. A letter map turns «كريم» into
 * «Krym», which is not a name anybody recognises; the dictionary is small on purpose and
 * only covers what it knows. Anything else falls back to the letter map.
 */
const WORDS: Record<string, string> = {
  'عبد': 'Abd', 'الله': 'Allah', 'عبدالله': 'Abdullah', 'محمد': 'Mohamed', 'أحمد': 'Ahmed',
  'محمود': 'Mahmoud', 'كريم': 'Karim', 'هالة': 'Hala', 'كامل': 'Kamel', 'هدى': 'Hoda',
  'سارة': 'Sara', 'منى': 'Mona', 'سمير': 'Samir', 'حسن': 'Hassan', 'حسين': 'Hussein',
  'سلمى': 'Salma', 'فاطمة': 'Fatma', 'الزهراء': 'Elzahraa', 'مصطفى': 'Mostafa',
  'إبراهيم': 'Ibrahim', 'يوسف': 'Youssef', 'علي': 'Ali', 'السيد': 'Elsayed',
  'الشافعي': 'Elshafy', 'النيل': 'Elnil', 'د': 'Dr.', 'د.': 'Dr.', 'معمل': 'Lab',
};

export function transliterate(text: string | null | undefined): string {
  if (!text) return '';
  // a name already written in Latin is left exactly as it is: we do not restyle a
  // product name or a spelling someone chose
  if (!/[\u0600-\u06FF]/.test(text)) return text.trim();
  const words = text.split(/\s+/).filter(Boolean);
  const mapped = words.map(w => WORDS[w] ?? WORDS[w.replace(/^ال/, 'ال')] ?? w);
  let out = mapped.join(' ');
  for (const [pattern, replacement] of MAP) out = out.replace(pattern, replacement);
  return out
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b([a-z])/g, (m, c: string) => c.toUpperCase());
}
