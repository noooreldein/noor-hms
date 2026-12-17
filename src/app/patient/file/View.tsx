'use client';
import { useEffect, useState } from 'react';
import { Ico } from '@/components/ui/Icon';
import { api } from '@/lib/client';
import { fmtDate, fmtDateTime } from '@/lib/dates';
import { doctorName } from '@/lib/format';
import { DateText } from '@/components/Unit';

const KIND_LABEL: Record<string, string> = { LAB: 'تحليل', IMAGING: 'أشعة', REPORT: 'تقرير' };

export default function MyMedicalFile() {
  const [data, setData] = useState<any>(null);
  useEffect(() => { api('/api/patient/file').then(setData).catch(() => {}); }, []);

  if (!data) return <div className="text-sm text-soft">جاري تحميل ملفك الطبي...</div>;
  const visits = data.visits.filter((v: any) => v.status === 'COMPLETED');

  return (
    <>
      <h1 className="mb-1 text-xl font-extrabold">ملفي الطبي</h1>
      <p className="mb-6 text-xs text-soft">تاريخ زياراتك وروشتاتك وتحاليلك وأشعتك — من كل عيادة زرتها عبر النظام</p>

      <div className="card mb-5">
        <div className="card-head"><h3 className="font-bold">تاريخ الزيارات</h3><span className="badge bg-primary-soft text-primary-text">{visits.length}</span></div>
        <div className="card-body">
          {visits.map((v: any) => (
            <div key={v.id} className="border-b border-line py-2.5 last:border-0">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">{doctorName(v.doctor)}</span>
                <span className="text-[11px] text-soft"><DateText value={v.date} time /></span>
              </div>
              <div className="text-[11px] text-soft">{v.clinic}{v.reason ? ` · ${v.reason}` : ''}</div>
            </div>
          ))}
          {!visits.length && <div className="py-6 text-center text-sm text-soft">لا زيارات مكتملة بعد</div>}
        </div>
      </div>

      <div className="card mb-5">
        <div className="card-head"><h3 className="font-bold">الروشتات</h3><span className="badge bg-primary-soft text-primary-text">{data.prescriptions.length}</span></div>
        <div className="card-body">
          {data.prescriptions.map((rx: any) => (
            <div key={rx.id} className="border-b border-line py-2.5 last:border-0">
              <div className="flex justify-between"><span className="text-sm font-semibold">{rx.diagnosis}</span>
                <span className="text-[11px] text-soft"><DateText value={rx.createdAt} /></span></div>
              <div className="text-[11px] text-soft">{doctorName(rx.doctor)} · {rx.clinic}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {(rx.medications as any[]).map((m: any, i: number) => (
                  <span key={i} className="rounded bg-canvas px-1.5 py-0.5 text-[10px]">{m.name}</span>
                ))}
              </div>
            </div>
          ))}
          {!data.prescriptions.length && <div className="py-6 text-center text-sm text-soft">لا روشتات بعد</div>}
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h3 className="font-bold">التحاليل والأشعة</h3><span className="badge bg-primary-soft text-primary-text">{data.attachments.length}</span></div>
        <div className="card-body grid gap-2.5 sm:grid-cols-2">
          {data.attachments.map((a: any) => (
            <div key={a.id} className="flex min-w-0 items-center gap-3 overflow-hidden rounded-xl border border-line p-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-lg">{a.mimeType.includes('pdf') ? <Ico name="file" className="h-5 w-5" /> : <Ico name="image" className="h-5 w-5" />}</div>
              <div className="min-w-0 grow">
                <div className="truncate text-sm font-semibold">{a.name}</div>
                <div className="text-[11px] text-soft">{KIND_LABEL[a.kind]} · <span className="whitespace-nowrap"><DateText value={a.createdAt} /></span>{a.notes ? ` · ${a.notes}` : ''}</div>
              </div>
              <a href={`/api/attachments/${a.id}`} target="_blank" className="shrink-0 text-xs font-bold text-primary-text">عرض</a>
            </div>
          ))}
          {!data.attachments.length && <div className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-soft sm:col-span-2">لم يرفع الطبيب تحاليل أو أشعة لملفك بعد</div>}
        </div>
      </div>
    </>
  );
}
