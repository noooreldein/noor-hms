/**
 * Counting in Arabic.
 *
 * Arabic does not say «6 تحليل» or «2 إيصال». It says تحليلين for two, 6 تحاليل for three to ten,
 * 11 تحليلًا from eleven to ninety-nine, and back to the singular at a hundred. A product that
 * writes the number next to a bare singular reads as machine Arabic to the person who owns the lab,
 * whatever else is right about it.
 *
 * One helper, used wherever a count is shown, so the same count never appears two ways.
 */

export interface CountForms {
  /** One: «تحليل واحد» — the whole phrase, because Arabic puts the number after the noun. */
  one: string;
  /** Two: «تحليلين» — also the whole phrase; the dual is a word, not a number and a noun. */
  two: string;
  /** Three to ten: «تحاليل». */
  few: string;
  /** Eleven and above: «تحليل». */
  many: string;
}

export const COUNTS = {
  test: { one: 'تحليل واحد', two: 'تحليلين', few: 'تحاليل', many: 'تحليل' },
  receipt: { one: 'إيصال واحد', two: 'إيصالين', few: 'إيصالات', many: 'إيصال' },
  invoice: { one: 'فاتورة واحدة', two: 'فاتورتين', few: 'فواتير', many: 'فاتورة' },
  sample: { one: 'عينة واحدة', two: 'عينتين', few: 'عينات', many: 'عينة' },
  patient: { one: 'مريض واحد', two: 'مريضين', few: 'مرضى', many: 'مريض' },
  visit: { one: 'زيارة واحدة', two: 'زيارتين', few: 'زيارات', many: 'زيارة' },
  payment: { one: 'دفعة واحدة', two: 'دفعتين', few: 'دفعات', many: 'دفعة' },
  appointment: { one: 'موعد واحد', two: 'موعدين', few: 'مواعيد', many: 'موعد' },
  supply: { one: 'صنف واحد', two: 'صنفين', few: 'أصناف', many: 'صنف' },
  lot: { one: 'دفعة واحدة', two: 'دفعتين', few: 'دفعات', many: 'دفعة' },
  order: { one: 'طلب واحد', two: 'طلبين', few: 'طلبات', many: 'طلب' },
} satisfies Record<string, CountForms>;

/** «تحليلين» · «6 تحاليل» · «11 تحليل» · «100 تحليل». */
export function arabicCount(n: number, forms: CountForms): string {
  const count = Math.max(0, Math.trunc(Number(n) || 0));
  if (count === 1) return forms.one;
  if (count === 2) return forms.two;
  const inHundred = count % 100;
  if (inHundred >= 3 && inHundred <= 10) return `${count} ${forms.few}`;
  // 11–99 takes the accusative singular, and so does anything over a hundred
  return `${count} ${forms.many}`;
}
