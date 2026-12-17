'use client';
import { useRef } from 'react';
import { doctorName } from '@/lib/format';
import { DateText } from '@/components/Unit';
import { isolateLtrRuns } from '@/lib/ltr-isolate';
import { clinicalVisits, missingNotes, type ClinicalAppointment, type ClinicalNote } from '@/lib/clinical-visits';

/** Numbers, dates and drug names stay whole inside Arabic text on screen too. */
const iso = (value: unknown) => isolateLtrRuns(String(value ?? ''));

/**
 * The patient's clinical record, one row per visit that happened.
 *
 * Every count on this panel comes from `clinicalVisits`, which is the only place that
 * decides what a visit is. The panel must not count anything itself: the defect it was
 * written for was a header that counted notes while the rows above it counted
 * appointments, on a screen where both said «زيارة».
 */
export function ClinicalVisitsPanel({
  appointments, notes, onRecord, onCopy, className = '',
}: {
  appointments: ClinicalAppointment[] | null | undefined;
  notes: ClinicalNote[] | null | undefined;
  onRecord?: (appointment: ClinicalAppointment) => void;
  /** pull a recorded visit forward into a new one */
  onCopy?: (note: ClinicalNote) => void;
  className?: string;
}) {
  const rows = clinicalVisits(appointments, notes);
  const openNotes = missingNotes(rows);
  const body = useRef<HTMLDivElement>(null);

  // the banner is the way to the visits it is counting, not a second place to say a number
  const jumpToMissing = () => {
    const first = body.current?.querySelector('[data-visit-note="0"]') as HTMLElement | null;
    if (first && body.current) body.current.scrollTop = first.offsetTop - 8;
  };

  return (
    <div className={`card ${className}`}>
      <div className="card-head">
        <h3 className="font-bold">زيارات وملاحظات طبية</h3>
        <span className="badge bg-primary-50 text-primary-700">{rows.length} زيارة</span>
      </div>
      <div ref={body} className="card-body max-h-[28rem] overflow-y-auto">
        {openNotes > 0 && (
          <button type="button" onClick={jumpToMissing}
            className="mb-2 block w-full rounded-lg bg-warn-fill px-3 py-2 text-start text-xs font-semibold text-warn-ink hover:underline">
            {openNotes} من {rows.length} زيارة لم تُسجل ملاحظتها بعد — اضغط لعرضها
          </button>
        )}
        {rows.map(v => {
          // the note is stored as JSON columns (diagnoses) and arrives from the API as-is
          const n: any = v.note;
          const d = v.doctor;
          return (
            <div key={v.key} data-visit-row={v.key} data-visit-note={v.hasNote ? '1' : '0'}
              className="border-b border-line py-3 last:border-0">
              <div className="mb-1 flex items-center justify-between">
                <div className="text-sm font-semibold">{doctorName(d?.name)} <span className="text-[11px] font-normal text-soft">{d?.specialty}</span></div>
                {/* the day of the visit, not the moment the row was written */}
                <div className="text-[11px] text-soft"><DateText value={v.at} /></div>
              </div>
              {n ? (
                <>
                  <div className="grid gap-1 text-[13px]">
                    <div><span className="text-soft">الشكوى: </span>{iso(n.complaint)}</div>
                    {n.examination && <div><span className="text-soft">الفحص: </span>{iso(n.examination)}</div>}
                    {Array.isArray(n.diagnoses) && n.diagnoses.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-soft">التشخيص: </span>
                        {(n.diagnoses as any[]).map((dg: any, i: number) => (
                          <span key={i} className="rounded bg-canvas px-1.5 py-0.5 text-[11px]">
                            {dg.code ? <span className="font-mono text-[10px] text-soft" dir="ltr">{dg.code} </span> : null}{iso(dg.text)}
                          </span>
                        ))}
                      </div>
                    )}
                    {n.plan && <div><span className="text-soft">الخطة: </span>{iso(n.plan)}</div>}
                    {n.followUpAt && <div className="text-[11px] text-primary-700">متابعة: <DateText value={n.followUpAt as string} /></div>}
                  </div>
                  <div className="mt-1 flex items-center gap-3">
                    {n.prescription && <a href={`/api/prescriptions/${(n.prescription as any).id}/pdf`} target="_blank" className="text-[11px] font-bold text-primary-600">طباعة الروشتة</a>}
                    {onCopy && (
                      <button className="text-[11px] text-soft hover:text-ink" onClick={() => onCopy(n)}>سحب كزيارة جديدة</button>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2 text-[13px]">
                  <span className="text-soft">الزيارة تمت — الملاحظة لم تُسجل بعد</span>
                  {onRecord && v.appointment && (
                    <button className="text-[11px] font-bold text-primary-600 hover:underline"
                      onClick={() => onRecord(v.appointment!)}>سجّل ملاحظة الزيارة</button>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {!rows.length && (
          <div className="py-6 text-center text-sm text-soft">لا زيارات تمت لهذا المريض بعد — الزيارة تظهر هنا بعد اكتمالها</div>
        )}
      </div>
    </div>
  );
}

export default ClinicalVisitsPanel;
