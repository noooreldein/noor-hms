/**
 * The shape of a visit note before it is stored.
 *
 * Diagnoses are a list because one visit can carry several, and each entry may
 * have a code (ICD or the clinic's own) or just free text: a doctor who does
 * not know the code must never be blocked from writing the diagnosis.
 */
export interface Diagnosis {
  code?: string;
  text: string;
}

export type DiagnosesResult = { ok: true; diagnoses: Diagnosis[] } | { ok: false; error: string };

export function normalizeDiagnoses(input: unknown): DiagnosesResult {
  if (input == null) return { ok: true, diagnoses: [] };
  if (!Array.isArray(input)) return { ok: false, error: 'التشخيص لازم يكون قائمة' };
  const diagnoses: Diagnosis[] = [];
  for (const raw of input) {
    if (typeof raw === 'string') {
      const text = raw.trim();
      if (text) diagnoses.push({ text });
      continue;
    }
    if (raw && typeof raw === 'object') {
      const entry = raw as { code?: unknown; text?: unknown };
      const text = String(entry.text ?? '').trim();
      const code = String(entry.code ?? '').trim();
      if (!text) {
        if (code) return { ok: false, error: 'التشخيص له كود بدون وصف' };
        continue;
      }
      diagnoses.push(code ? { code, text } : { text });
      continue;
    }
    return { ok: false, error: 'صيغة التشخيص غير صحيحة' };
  }
  return { ok: true, diagnoses };
}

export interface VisitNoteSections {
  complaint?: string | null;
  examination?: string | null;
  diagnoses?: Diagnosis[];
  plan?: string | null;
  followUpAt?: Date | null;
}

/** One-line summary used by the visit history list. */
export function visitSummary(note: { diagnoses?: unknown; complaint?: string | null }): string {
  const diagnoses = Array.isArray(note.diagnoses) ? (note.diagnoses as Diagnosis[]) : [];
  const first = diagnoses.map(d => d.text).filter(Boolean).join('، ');
  return first || note.complaint || 'زيارة بدون تشخيص مسجل';
}
