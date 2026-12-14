'use client';
import { doctorName } from '@/lib/format';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api, listOf } from '@/lib/client';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Badge, statusBadge } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { fmtDate, fmtDateTime } from '@/lib/dates';
import { fmtEGP } from '@/lib/money';
import { VisitNoteEditor } from '@/components/VisitNoteEditor';
import { VitalsPanel } from '@/components/VitalsPanel';
import { isolateLtrRuns } from '@/lib/ltr-isolate';
import { DateField } from '@/components/ui/DateField';
import { Ident } from '@/components/ui/Ident';
import { DateText } from '@/components/Unit';

/** Numbers, dates and drug names stay whole inside Arabic text on screen too. */
const iso = (value: unknown) => isolateLtrRuns(String(value ?? ''));

const KIND_LABEL: Record<string, string> = { LAB: 'تحليل', IMAGING: 'أشعة', REPORT: 'تقرير' };

export default function PatientFilePage() {
  const { id } = useParams();
  const { toast } = useToast();
  const [data, setData] = useState<any>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<any>({});
  const [upload, setUpload] = useState<any>(null); // {kind} modal
  const [upName, setUpName] = useState('');
  const [upNotes, setUpNotes] = useState('');
  const [upData, setUpData] = useState('');
  const [busy, setBusy] = useState(false);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [visitOpen, setVisitOpen] = useState(false);
  const [warn, setWarn] = useState('');

  const load = useCallback(() => {
    api(`/api/patients/${id}`).then(setData).catch(e => toast(e.message, 'err'));
  }, [id, toast]);
  useEffect(load, [load]);
  useEffect(() => { api('/api/doctors').then(d => setDoctors(listOf(d))).catch(() => {}); }, []);

  if (!data) return <div className="text-sm text-slate-500">جاري تحميل الملف...</div>;
  const p = data.patient;
  const labs = data.attachments.filter((a: any) => a.kind === 'LAB');
  const imaging = data.attachments.filter((a: any) => a.kind === 'IMAGING');
  const reports = data.attachments.filter((a: any) => a.kind === 'REPORT');

  const startEdit = () => { setWarn(''); setForm({ name: p.name, phone: p.phone, gender: p.gender || '', address: p.address || '', notes: p.notes || '', nationalId: p.nationalId || '', birthDate: p.birthDate ? String(p.birthDate).slice(0, 10) : '' }); setEditing(true); };
  const saveEdit = async () => {
    try {
      const res = await api(`/api/patients/${id}`, { method: 'PATCH', body: form });
      if (res?.warnings?.length) { setWarn(res.warnings[0]); toast('تم الحفظ مع تنبيه', 'err'); load(); return; }
      toast('تم حفظ الملف ✓');
      setEditing(false); load();
    }
    catch (e: any) { toast(e.message, 'err'); }
  };

  const onFile = (e: any) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) return toast('الملف أكبر من 3 ميجا', 'err');
    const r = new FileReader();
    r.onload = () => setUpData(String(r.result));
    r.readAsDataURL(f);
  };

  const submitUpload = async () => {
    if (!upName || !upData) return toast('اكتب اسم التحليل وارفع الملف', 'err');
    setBusy(true);
    try {
      await api(`/api/patients/${id}/attachments`, { method: 'POST', body: { kind: upload.kind, name: upName, notes: upNotes, data: upData } });
      toast('تم إرفاقه في الملف الطبي ✓'); setUpload(null); setUpName(''); setUpNotes(''); setUpData(''); load();
    } catch (e: any) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  const delAttachment = async (aid: string) => {
    try { await api(`/api/attachments/${aid}`, { method: 'DELETE' }); load(); toast('تم الحذف'); }
    catch (e: any) { toast(e.message, 'err'); }
  };

  const AttachmentList = ({ items, kind }: { items: any[]; kind: string }) => (
    <div className="grid gap-2.5 sm:grid-cols-2">
      {items.map(a => (
        <div key={a.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-lg">{a.mimeType.includes('pdf') ? '📄' : '🖼️'}</div>
          <div className="min-w-0 grow">
            <div className="truncate text-sm font-semibold">{a.name}</div>
            <div className="text-[11px] text-slate-500"><DateText value={a.createdAt} />{a.notes ? ` · ${a.notes}` : ''}</div>
          </div>
          <a href={`/api/attachments/${a.id}`} target="_blank" className="text-xs font-bold text-primary-600">عرض</a>
          <button onClick={() => delAttachment(a.id)} className="text-xs text-red-400 hover:text-red-600">حذف</button>
        </div>
      ))}
      {!items.length && <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">لا يوجد {KIND_LABEL[kind]} مرفق</div>}
      <button onClick={() => setUpload({ kind })} className="rounded-xl border border-dashed border-primary-300 p-3 text-xs font-bold text-primary-600 hover:bg-primary-50">+ إضافة {KIND_LABEL[kind]}</button>
    </div>
  );

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/dashboard/patients" className="text-xs text-slate-400 hover:text-slate-600">→ كل المرضى</Link>
          <h1 className="text-xl font-extrabold">الملف الطبي — {p.name}</h1>
          <div className="text-xs text-slate-500">كل ما يخص المريض: زيارات، روشتات، تحاليل، أشعة</div>
        </div>
        <div className="flex items-center gap-2">
          <a href={`/api/patients/${id}/export`} className="btn-outline btn-sm inline-block">تصدير الملف</a>
          <Button size="sm" variant="outline" onClick={() => setVisitOpen(true)}>+ زيارة جديدة</Button>
          <Button size="sm" onClick={startEdit}>تعديل البيانات</Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* info */}
        <div className="card">
          <div className="card-head"><h3 className="font-bold">البيانات الأساسية</h3></div>
          <div className="card-body text-sm">
            <div className="flex justify-between border-b border-slate-100 py-2"><span className="text-slate-500">الهاتف</span><Ident className="font-mono">{p.phone}</Ident></div>
            <div className="flex justify-between border-b border-slate-100 py-2"><span className="text-slate-500">الرقم القومي</span><span className="font-mono" dir="ltr">{p.nationalId || '—'}</span></div>
            <div className="flex justify-between border-b border-slate-100 py-2"><span className="text-slate-500">البريد</span><span dir="ltr">{p.email || '—'}</span></div>
            <div className="flex justify-between border-b border-slate-100 py-2"><span className="text-slate-500">النوع</span><span>{p.gender || '—'}</span></div>
            <div className="flex justify-between border-b border-slate-100 py-2"><span className="text-slate-500">تاريخ الميلاد</span><span>{p.birthDate ? fmtDate(p.birthDate) : '—'}</span></div>
            <div className="flex justify-between border-b border-slate-100 py-2"><span className="text-slate-500">العنوان</span><span>{p.address || '—'}</span></div>
            <div className="flex justify-between py-2"><span className="text-slate-500">مسجل منذ</span><span><DateText value={p.createdAt} /></span></div>
          </div>
        </div>

        {/* visits timeline */}
        <div className="card lg:col-span-2">
          <div className="card-head"><h3 className="font-bold">تاريخ الزيارات</h3><span className="badge bg-primary-50 text-primary-700">{data.visits.length} زيارة</span></div>
          <div className="card-body max-h-96 overflow-y-auto">
            {data.visits.map((v: any) => {
              const s = statusBadge(v.status);
              return (
                <div key={v.id} className="flex items-center justify-between border-b border-slate-100 py-2.5 last:border-0">
                  <div>
                    <div className="text-sm font-semibold">{doctorName(v.doctor.name)} <span className="text-[11px] font-normal text-slate-500">{v.doctor.specialty}</span></div>
                    <div className="text-[11px] text-slate-500"><DateText value={v.date} time />{v.reason ? ` · ${v.reason}` : ''}</div>
                  </div>
                  <Badge tone={s.tone} shape={s.shape}>{s.label}</Badge>
                </div>
              );
            })}
            {!data.visits.length && <div className="py-6 text-center text-sm text-slate-500">لا زيارات بعد</div>}
          </div>
        </div>

        {/* notes */}
        <div className="card lg:col-span-3">
          <div className="card-head"><h3 className="font-bold">ملاحظات طبية</h3></div>
          <div className="card-body text-sm">
            {p.notes ? <div className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3">{p.notes}</div>
              : <div className="text-slate-400">لا ملاحظات — أضفها من "تعديل البيانات"</div>}
          </div>
        </div>

        {/* visit notes: the clinical record, newest first */}
        <div className="card lg:col-span-3">
          <div className="card-head">
            <h3 className="font-bold">زيارات وملاحظات طبية</h3>
            <span className="badge bg-primary-50 text-primary-700">{data.visitNotes?.length ?? 0} زيارة</span>
          </div>
          <div className="card-body max-h-[28rem] overflow-y-auto">
            {(data.visitNotes ?? []).map((v: any) => (
              <div key={v.id} className="border-b border-slate-100 py-3 last:border-0">
                <div className="mb-1 flex items-center justify-between">
                  <div className="text-sm font-semibold">{doctorName(v.doctor?.name)} <span className="text-[11px] font-normal text-slate-500">{v.doctor?.specialty}</span></div>
                  <div className="text-[11px] text-slate-500"><DateText value={v.createdAt} time /></div>
                </div>
                <div className="grid gap-1 text-[13px]">
                  <div><span className="text-slate-500">الشكوى: </span>{iso(v.complaint)}</div>
                  {v.examination && <div><span className="text-slate-500">الفحص: </span>{iso(v.examination)}</div>}
                  {Array.isArray(v.diagnoses) && v.diagnoses.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-slate-500">التشخيص: </span>
                      {v.diagnoses.map((d: any, i: number) => (
                        <span key={i} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px]">
                          {d.code ? <span className="font-mono text-[10px] text-slate-500" dir="ltr">{d.code} </span> : null}{iso(d.text)}
                        </span>
                      ))}
                    </div>
                  )}
                  {v.plan && <div><span className="text-slate-500">الخطة: </span>{iso(v.plan)}</div>}
                  {v.followUpAt && <div className="text-[11px] text-primary-700">متابعة: <DateText value={v.followUpAt} /></div>}
                </div>
                <div className="mt-1 flex items-center gap-3">
                  {v.prescription && <a href={`/api/prescriptions/${v.prescription.id}/pdf`} target="_blank" className="text-[11px] font-bold text-primary-600">طباعة الروشتة</a>}
                  <button className="text-[11px] text-slate-500 hover:text-slate-700"
                    onClick={async () => {
                      try {
                        await api(`/api/patients/${id}/visits`, { method: 'POST', body: { doctorId: v.doctorId, copyFromId: v.id } });
                        toast('تم سحب الزيارة لزيارة جديدة — راجعها وعدّلها'); load();
                      } catch (e: any) { toast(e.message, 'err'); }
                    }}>سحب كزيارة جديدة</button>
                </div>
              </div>
            ))}
            {!(data.visitNotes ?? []).length && (
              <div className="py-6 text-center text-sm text-slate-500">لا زيارات مسجلة — اضغط «+ زيارة جديدة»</div>
            )}
          </div>
        </div>

        <VitalsPanel patientId={String(id)} />

        {/* prescriptions */}
        <div className="card lg:col-span-2">
          <div className="card-head"><h3 className="font-bold">الروشتات</h3><span className="badge bg-primary-50 text-primary-700">{data.prescriptions.length}</span></div>
          <div className="card-body max-h-80 overflow-y-auto">
            {data.prescriptions.map((rx: any) => (
              <div key={rx.id} className="border-b border-slate-100 py-2.5 last:border-0">
                <div className="flex justify-between"><span className="text-sm font-semibold">{iso(rx.diagnosis)}</span><span className="text-[11px] text-slate-500"><DateText value={rx.createdAt} /></span></div>
                <div className="text-[11px] text-slate-500">{doctorName(rx.doctor.name)} · {(rx.medications as any[]).length} دواء
                  <a href={`/api/prescriptions/${rx.id}/pdf`} target="_blank" className="ms-2 font-bold text-primary-600">طباعة</a>
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {(rx.medications as any[]).slice(0, 4).map((m, i) => (
                    <span key={i} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px]">{iso(m.name)}</span>
                  ))}
                  {(rx.medications as any[]).length > 4 && <span className="text-[10px] text-slate-400">+{(rx.medications as any[]).length - 4}</span>}
                </div>
              </div>
            ))}
            {!data.prescriptions.length && <div className="py-6 text-center text-sm text-slate-500">لا روشتات بعد</div>}
          </div>
        </div>

        {/* invoices summary */}
        <div className="card">
          <div className="card-head"><h3 className="font-bold">الفواتير</h3></div>
          <div className="card-body max-h-80 overflow-y-auto text-sm">
            {data.invoices.map((inv: any) => (
              <div key={inv.id} className="flex justify-between border-b border-slate-100 py-2 last:border-0">
                <Ident className="font-mono text-xs">{inv.number}</Ident>
                <span className="flex items-center gap-2">
                  <a href={`/api/invoices/${inv.id}/pdf`} target="_blank" className="text-[11px] font-bold text-primary-600">طباعة</a>
                  <span className="font-bold">{fmtEGP(inv.total)}</span>
                </span>
              </div>
            ))}
            {!data.invoices.length && <div className="py-6 text-center text-slate-500">لا فواتير</div>}
          </div>
        </div>

        {/* labs */}
        <div className="card lg:col-span-3">
          <div className="card-head"><h3 className="font-bold">التحاليل</h3><span className="badge bg-emerald-50 text-emerald-700">{labs.length}</span></div>
          <div className="card-body"><AttachmentList items={labs} kind="LAB" /></div>
        </div>
        <div className="card lg:col-span-2">
          <div className="card-head"><h3 className="font-bold">الأشعة والصور</h3></div>
          <div className="card-body"><AttachmentList items={imaging} kind="IMAGING" /></div>
        </div>
        <div className="card">
          <div className="card-head"><h3 className="font-bold">تقارير أخرى</h3></div>
          <div className="card-body"><AttachmentList items={reports} kind="REPORT" /></div>
        </div>
      </div>

      {editing && (
        <Modal title={`تعديل بيانات ${p.name}`} onClose={() => setEditing(false)} width={520}>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="field-label">الاسم</label><input className="inp" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
            <div><label className="field-label">الهاتف</label><input className="inp" dir="ltr" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
            <div><label className="field-label">النوع</label>
              <select className="inp" value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })}>
                <option value="">—</option><option value="ذكر">ذكر</option><option value="أنثى">أنثى</option>
              </select></div>
            <div><label className="field-label">الرقم القومي</label>
              <input className="inp" dir="ltr" inputMode="numeric" maxLength={14} value={form.nationalId ?? ''}
                onChange={e => setForm({ ...form, nationalId: e.target.value })} /></div>
            <div><label className="field-label">تاريخ الميلاد</label>
              <DateField value={form.birthDate ?? ''} onChange={iso => setForm({ ...form, birthDate: iso })} /></div>
            <div><label className="field-label">العنوان</label><input className="inp" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} /></div>
            <div className="col-span-2"><label className="field-label">ملاحظات طبية</label>
              <textarea className="inp min-h-24" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
          {warn && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">{warn}</p>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setEditing(false); setWarn(''); }}>إغلاق</Button>
            <Button onClick={saveEdit}>حفظ</Button>
          </div>
        </Modal>
      )}

      {visitOpen && (
        <Modal title="زيارة جديدة" onClose={() => setVisitOpen(false)} width={640}>
          <VisitNoteEditor
            patientId={String(id)}
            doctors={doctors}
            visits={(data.visitNotes ?? []).map((v: any) => ({ ...v, summary: (v.diagnoses ?? []).map((d: any) => d.text).join('، ') }))}
            onSaved={() => { setVisitOpen(false); load(); }}
            onCancel={() => setVisitOpen(false)}
          />
        </Modal>
      )}

      {upload && (
        <Modal title={`إضافة ${KIND_LABEL[upload.kind]}`} onClose={() => setUpload(null)} width={460}>
          <label className="field-label">اسم التحليل / الفحص</label>
          <input className="inp" value={upName} onChange={e => setUpName(e.target.value)} placeholder="مثال: صورة دم كاملة" />
          <label className="field-label mt-2">ملاحظة (اختياري)</label>
          <input className="inp" value={upNotes} onChange={e => setUpNotes(e.target.value)} placeholder="النتيجة أو ملخص" />
          <label className="field-label mt-2">الملف (صورة أو PDF — حتى 3 ميجا)</label>
          <input type="file" accept="image/*,application/pdf" onChange={onFile}
            className="w-full rounded-lg border border-slate-200 p-2 text-xs" />
          {upData && <p className="mt-1 text-[11px] text-emerald-600">تم تجهيز الملف ✓</p>}
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setUpload(null)}>إلغاء</Button>
            <Button onClick={submitUpload} disabled={busy}>{busy ? 'جاري الرفع...' : 'إرفاق في الملف'}</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
