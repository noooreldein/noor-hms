/**
 * The words the clinic hears about a batch. Kept apart from `pharmacy.ts` so the
 * prescribing screen can show the same sentence without pulling the database
 * layer into the browser bundle.
 */
export function expiredMedicineMessage(name: string): string {
  return `«${name}» منتهي الصلاحية — ممنوع الصرف. لازم يتشطب من المخزون (تلف — انتهاء صلاحية).`;
}
