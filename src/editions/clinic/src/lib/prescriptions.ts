/**
 * Prescription lines, tied to the shelf.
 *
 * A prescription used to be a list of typed names: the doctor wrote «باراسيتامول»
 * and the pharmacy had to guess which box that meant. The guess is where the
 * expiry rule stopped working, because a pharmacist who picks a different box
 * never trips it. Every line now carries the catalogue medicine it refers to,
 * and the same expiry check the counter applies runs at prescribing time, so an
 * expired batch is refused in the room where it is chosen rather than at the
 * counter where the patient is already waiting.
 */
import { prisma } from './db';
import { daysUntil, expiryState } from './expiry';
import { shelfItems } from './edition-extras';
import { expiredMedicineMessage } from './pharmacy-messages';

export interface PrescriptionMedication {
  /** Catalogue medicine this line refers to, when the clinic stocks it. */
  medicineId: string | null;
  name: string;
  dose: string;
  duration: string | null;
  days: number | null;
}

export type PreparedPrescription =
  | { ok: true; medications: PrescriptionMedication[]; warnings: string[] }
  | { ok: false; code: 'EMPTY' | 'NO_NAME' | 'EXPIRED'; error: string };

const fold = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase();

interface ShelfItem { id: string; name: string; stock: number; minStock: number; expiryDate: Date | null }

/**
 * Turn request lines into stored lines: resolve each to the shelf, refuse an
 * expired batch with the pharmacy's own sentence, and collect the things the
 * doctor should know but must not be blocked on (a drug bought outside, an
 * empty shelf, a batch about to expire).
 */
export async function preparePrescription(clinicId: string, raw: unknown): Promise<PreparedPrescription> {
  if (!Array.isArray(raw) || !raw.length) {
    return { ok: false, code: 'EMPTY', error: 'أضف دواءً واحداً على الأقل' };
  }

  // the shelf exists only in the clinic edition; the lab's version returns none
  const shelf = await shelfItems(clinicId);
  const byId = new Map(shelf.map(m => [m.id, m as ShelfItem]));
  const byName = new Map(shelf.map(m => [fold(m.name), m as ShelfItem]));

  const medications: PrescriptionMedication[] = [];
  const warnings: string[] = [];

  for (const entry of raw as Record<string, unknown>[]) {
    const typedName = String(entry?.name ?? '').trim();
    const rawId = entry?.medicineId == null ? '' : String(entry.medicineId).trim();
    const onShelf: ShelfItem | undefined = rawId ? byId.get(rawId) : typedName ? byName.get(fold(typedName)) : undefined;
    const name = onShelf?.name ?? typedName;

    if (!name) return { ok: false, code: 'NO_NAME', error: 'أدخل اسم الدواء في كل سطر' };
    if (!onShelf && rawId) return { ok: false, code: 'NO_NAME', error: `«${name}» غير موجود في مخزون العيادة — اختر من المخزون أو اكتب الاسم كما هو مسجل فيه` };

    if (onShelf) {
      const state = expiryState(onShelf.expiryDate);
      if (state === 'expired') {
        return { ok: false, code: 'EXPIRED', error: expiredMedicineMessage(onShelf.name) };
      }
      if (onShelf.stock <= 0) {
        warnings.push(`«${onShelf.name}» نفد مخزونه — ستُكتب الروشتة لكن الصيدلية لن تجد منه.`);
      } else if (state === 'expiring') {
        const days = daysUntil(onShelf.expiryDate);
        warnings.push(`«${onShelf.name}» يقترب من الانتهاء${days == null ? '' : ` (${days} يوم)`} — راجع الصلاحية قبل الصرف.`);
      }
    } else {
      warnings.push(`«${name}» غير موجود في مخزون العيادة — يشتريه المريض من خارج العيادة.`);
    }

    medications.push({
      medicineId: onShelf?.id ?? null,
      name,
      dose: String(entry?.dose ?? '').trim(),
      duration: entry?.duration == null || entry.duration === '' ? null : String(entry.duration).trim(),
      days: entry?.days == null || entry.days === '' ? null : Number(entry.days),
    });
  }

  return { ok: true, medications, warnings };
}
