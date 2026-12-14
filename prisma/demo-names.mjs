/**
 * Every person the demo seed invents, in one place.
 *
 * The seed writes these names and nothing else, and scripts/make-demo-fixtures.mjs refuses to
 * build the public demo from a database that holds any person whose name is not in this list. A
 * demo shown to clinics must not be able to carry a real patient, and "I checked" is not a
 * mechanism: the list is.
 *
 * If a name is added here it appears in the demo; if it is added to a database some other way, the
 * fixture generator stops before it writes anything.
 */
export const STAFF = ['د. هدى الشافعي', 'سلمى محمود'];

export const DOCTORS = [
  'د. هدى الشافعي',
  'د. كريم عبد الله',
  'د. منى سليم',
  'د. أحمد فتحي',
  'د. سارة الجندي',
  'د. محمود عبد الرحمن',
  'د. نهى الشربيني',
  'د. خالد منصور',
  'د. ياسمين رشاد',
  'د. طارق عبد العزيز',
  'د. هالة كامل',
];

export const PATIENTS = [
  'أحمد سمير عبد الحميد',
  'منى عبد الرحمن',
  'محمود السيد حسن',
  'فاطمة الزهراء محمد',
  'يوسف إبراهيم',
  'سارة مصطفى كامل',
  'عمر خالد عبد العال',
  'نور الهدى سعد',
  'حسين عادل',
];

/** Every name the demo may contain, as a set for the generator's guard. */
export const DEMO_NAMES = new Set([...STAFF, ...DOCTORS, ...PATIENTS]);
