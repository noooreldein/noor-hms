'use client';
import { useState } from 'react';
import { Ico } from '@/components/ui/Icon';
import { api } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { DateField } from '@/components/ui/DateField';

interface DiagnosisLine { code: string; text: string }
interface VisitRow {
  id: string;
  createdAt: string;
  complaint: string;
  examination?: string | null;
  diagnoses?: DiagnosisLine[];
  plan?: string | null;
  followUpAt?: string | null;
  doctor?: { name: string; specialty?: string };
  summary?: string;
}

const emptyLine = (): DiagnosisLine => ({ code: '', text: '' });

/** YYYY-MM-DD in the browser's own timezone. */
function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * The four sections a visit note is written in. Diagnoses are a list: a code is
 * optional and free text is always enough. A previous visit can be pulled
 * forward to start from, and the note records which one it came from.
 */
export function VisitNoteEditor({
  patientId, doctors, visits, onSaved, onCancel, appointmentId = null, presetDoctorId, presetDate,
}: {
  patientId: string;
  doctors: { id: string; name: string; specialty?: string }[];
  visits: VisitRow[];
  onSaved: () => void;
  onCancel: () => void;
  /** the appointment this note belongs to, when the note is written from a visit */
  appointmentId?: string | null;
  presetDoctorId?: string;
  presetDate?: string;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [copyFromId, setCopyFromId] = useState('');
  const [form, setForm] = useState({
    doctorId: presetDoctorId ?? doctors[0]?.id ?? '',
    // the day the patient was seen, editable: a note written the morning after belongs
    // to yesterday, and without this the record is permanently dated when someone typed
    // the desk's own calendar day, not the UTC one: todayISO() slices an ISO string, which
    // is yesterday for anyone east of Greenwich between midnight and their offset
    noteDate: presetDate || localToday(),
    complaint: '',
    examination: '',
    plan: '',
    followUpAt: '',
    diagnoses: [emptyLine()] as DiagnosisLine[],
  });

  const setLine = (index: number, patch: Partial<DiagnosisLine>) => {
    setForm(f => ({ ...f, diagnoses: f.diagnoses.map((d, i) => (i === index ? { ...d, ...patch } : d)) }));
  };

  const pullForward = async (visitId: string) => {
    setCopyFromId(visitId);
    if (!visitId) return;
    try {
      const { visit } = await api(`/api/patients/${patientId}/visits/${visitId}`);
      setForm(f => ({
        ...f,
        complaint: visit.complaint ?? '',
        examination: visit.examination ?? '',
        plan: visit.plan ?? '',
        followUpAt: visit.followUpAt ? String(visit.followUpAt).slice(0, 10) : '',
        diagnoses: Array.isArray(visit.diagnoses) && visit.diagnoses.length
          ? visit.diagnoses.map((d: DiagnosisLine) => ({ code: d.code ?? '', text: d.text ?? '' }))
          : [emptyLine()],
      }));
      toast('تم نسخ الزيارة السابقة — عدّل ثم احفظ');
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const save = async () => {
    if (!form.complaint.trim()) return toast('الشكوى مطلوبة', 'err');
    setBusy(true);
    try {
      await api(`/api/patients/${patientId}/visits`, {
        method: 'POST',
        body: {
          doctorId: form.doctorId,
          noteDate: form.noteDate || null,
          complaint: form.complaint,
          examination: form.examination,
          plan: form.plan,
          followUpAt: form.followUpAt || null,
          diagnoses: form.diagnoses.filter(d => d.text.trim()).map(d => ({ code: d.code.trim() || undefined, text: d.text.trim() })),
          ...(copyFromId ? { copyFromId } : {}),
          ...(appointmentId ? { appointmentId } : {}),
        },
      });
      toast('تم حفظ الزيارة ✓');
      onSaved();
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="field-label">تاريخ الزيارة</label>
          <DateField value={form.noteDate} onChange={iso => setForm({ ...form, noteDate: iso })} />
        </div>
        <div>
          <label className="field-label">الطبيب</label>
          <select className="inp" value={form.doctorId} onChange={e => setForm({ ...form, doctorId: e.target.value })}>
            {doctors.map(d => <option key={d.id} value={d.id}>{d.name}{d.specialty ? ` — ${d.specialty}` : ''}</option>)}
          </select>
        </div>
        <div>
          <label className="field-label">اسحب زيارة سابقة (اختياري)</label>
          <select className="inp" value={copyFromId} onChange={e => pullForward(e.target.value)}>
            <option value="">— زيارة جديدة —</option>
            {visits.map(v => (
              <option key={v.id} value={v.id}>
                {String(v.createdAt).slice(0, 10)} · {v.summary || v.complaint}
              </option>
            ))}
          </select>
        </div>
      </div>

      <label className="field-label mt-2">الشكوى</label>
      <textarea className="inp min-h-16" value={form.complaint} onChange={e => setForm({ ...form, complaint: e.target.value })}
        placeholder="ما يشكو منه المريض" />

      <label className="field-label mt-2">الفحص</label>
      <textarea className="inp min-h-16" value={form.examination} onChange={e => setForm({ ...form, examination: e.target.value })}
        placeholder="نتائج الفحص الإكلينيكي" />

      <label className="field-label mt-2">التشخيص</label>
      {form.diagnoses.map((d, i) => (
        <div key={i} className="mb-1.5 flex items-center gap-2">
          <input className="inp w-28" dir="ltr" placeholder="كود (اختياري)" value={d.code} onChange={e => setLine(i, { code: e.target.value })} />
          <input className="inp grow" placeholder="التشخيص" value={d.text} onChange={e => setLine(i, { text: e.target.value })} />
          <button type="button" className="text-xs text-bad-ink hover:text-bad-ink"
            onClick={() => setForm(f => ({ ...f, diagnoses: f.diagnoses.length > 1 ? f.diagnoses.filter((_, x) => x !== i) : [emptyLine()] }))}><Ico name="close" className="h-4 w-4" /></button>
        </div>
      ))}
      <button type="button" className="text-xs font-bold text-primary-600" onClick={() => setForm(f => ({ ...f, diagnoses: [...f.diagnoses, emptyLine()] }))}>
        + تشخيص آخر
      </button>

      <label className="field-label mt-2">الخطة</label>
      <textarea className="inp min-h-20" value={form.plan} onChange={e => setForm({ ...form, plan: e.target.value })}
        placeholder="العلاج، الروشتة، تعليمات المتابعة" />

      <label className="field-label mt-2">تاريخ المتابعة (اختياري)</label>
      <DateField value={form.followUpAt} onChange={iso => setForm({ ...form, followUpAt: iso })} />

      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>إلغاء</Button>
        <Button onClick={save} disabled={busy}>{busy ? 'جاري الحفظ...' : 'حفظ الزيارة'}</Button>
      </div>
    </div>
  );
}

export default VisitNoteEditor;
