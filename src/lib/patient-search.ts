/**
 * Patient lookup and patient writes.
 *
 * Search has to match how people actually type: أ إ آ ا، ة ه، ى ي, tashkeel,
 * doubled spaces, Arabic-Indic digits, phone numbers with spaces or dashes.
 * Every patient row keeps two folded copies of what identifies it (`nameNorm`,
 * `phoneNorm`) and the national ID stored already normalized, so a query is a
 * single indexed comparison instead of a scan with a function on the column.
 *
 * The same folding runs on write and on read; a row written before this stage
 * is backfilled by the migration.
 */
import type { Prisma } from '@prisma/client';
import { normalizeArabic, normalizePhone } from './arabic-text';
import { foldArabicDigits, parseNationalId } from './national-id';
import { normalizeGender } from './gender';

/** Folded name key: letters and digits only, one space between words. */
export function searchNameKey(input: unknown): string {
  return normalizeArabic(foldArabicDigits(String(input ?? '')))
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Folded phone key: digits only, so 0100 123 4567 and ٠١٠٠١٢٣٤٥٦٧ agree. */
export function searchPhoneKey(input: unknown): string {
  return normalizePhone(foldArabicDigits(String(input ?? '')));
}

/**
 * The OR conditions a search box turns into. Empty query = no filter.
 * Names use `contains` (trigram index when pg_trgm is available); phones and
 * national IDs use `startsWith`, which a btree index serves exactly.
 */
export function patientSearchConditions(query: string): Prisma.PatientWhereInput[] {
  const nameKey = searchNameKey(query);
  const digits = searchPhoneKey(query);
  const conditions: Prisma.PatientWhereInput[] = [];
  if (nameKey) conditions.push({ nameNorm: { contains: nameKey } });
  if (digits.length >= 2) {
    conditions.push({ phoneNorm: { startsWith: digits } });
    conditions.push({ nationalId: { startsWith: digits } });
    // the file number is what a patient quotes on the phone, so reception searches it too
    const fileNo = Number(digits);
    if (Number.isInteger(fileNo)) conditions.push({ fileNo });
  }
  return conditions;
}

export interface PatientWriteInput {
  name?: unknown;
  phone?: unknown;
  nationalId?: unknown;
  email?: unknown;
  gender?: unknown;
  birthDate?: unknown;
  address?: unknown;
  notes?: unknown;
}

export type PatientWriteResult =
  | {
      ok: true;
      data: Prisma.PatientUncheckedCreateInput | Prisma.PatientUncheckedUpdateInput;
      warnings: string[];
      /** false when the national ID was saved with a check digit that does not match. */
      checksumOk?: boolean;
    }
  | { ok: false; error: string };

/**
 * Turn a request body into a Patient write. `partial` is for PATCH: absent
 * fields are left alone instead of being cleared.
 *
 * The national ID is normalized and structurally validated here; a mismatch in
 * the unofficial check digit, or a date of birth that disagrees with the ID, is
 * reported as a warning and never blocks the desk.
 */
export function buildPatientWrite(body: PatientWriteInput, opts: { partial?: boolean } = {}): PatientWriteResult {
  const partial = opts.partial ?? false;
  const data: Record<string, unknown> = {};
  const warnings: string[] = [];
  let checksumOk: boolean | undefined;

  if (!partial || body.name !== undefined) {
    const name = String(body.name ?? '').trim();
    if (!name) return { ok: false, error: 'اسم المريض مطلوب' };
    data.name = name;
    data.nameNorm = searchNameKey(name);
  }

  if (!partial || body.phone !== undefined) {
    const phone = String(body.phone ?? '').trim();
    data.phone = phone;
    data.phoneNorm = searchPhoneKey(phone);
  }

  if (!partial || body.nationalId !== undefined) {
    const raw = String(body.nationalId ?? '').trim();
    if (!raw) {
      data.nationalId = null;
    } else {
      const parsed = parseNationalId(raw);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      data.nationalId = parsed.info.nationalId;
      checksumOk = parsed.info.checksumOk;
      if (!parsed.info.checksumOk) {
        warnings.push('الرقم القومي محفوظ لكن رقم التحقق الأخير لا يطابق الحساب المتداول — راجع الرقم');
      }
      // The ID is authoritative for date of birth and gender; fill what is
      // missing and warn when the typed value disagrees.
      const derivedBirth = parsed.info.birthDate;
      // the parser says MALE/FEMALE, the clinic stores M/F: one vocabulary, decided in
      // src/lib/gender.ts, so a stored value can never be a third spelling again
      const derivedGender = normalizeGender(parsed.info.gender);
      const typedBirth = body.birthDate ? new Date(String(body.birthDate)) : null;
      const typedBirthKey = typedBirth && !Number.isNaN(typedBirth.getTime())
        ? typedBirth.toISOString().slice(0, 10)
        : null;
      if (!typedBirthKey) {
        data.birthDate = new Date(`${derivedBirth}T00:00:00.000Z`);
      } else if (typedBirthKey !== derivedBirth) {
        warnings.push(`تاريخ الميلاد المسجل (${typedBirthKey}) لا يطابق الرقم القومي (${derivedBirth})`);
      }
      const typedGender = normalizeGender(body.gender);
      if (!typedGender) {
        data.gender = derivedGender;
      } else if (typedGender !== derivedGender) {
        warnings.push('النوع المسجل لا يطابق الرقم القومي');
      }
    }
  }

  if (body.email !== undefined) data.email = body.email ? String(body.email).trim() : null;
  if (body.address !== undefined) data.address = body.address ? String(body.address).trim() : null;
  if (body.notes !== undefined) data.notes = body.notes ? String(body.notes).trim() : null;
  if (body.birthDate !== undefined && !data.birthDate) {
    data.birthDate = body.birthDate ? new Date(String(body.birthDate)) : null;
  }
  if (body.gender !== undefined && !data.gender) data.gender = normalizeGender(body.gender);

  return { ok: true, data: data as Prisma.PatientUncheckedCreateInput, warnings, checksumOk };
}
