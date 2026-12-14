'use client';
import { useEffect, useState } from 'react';
import { api, listOf } from '@/lib/client';
import { Table } from '@/components/ui/Table';
import { Badge, statusBadge } from '@/components/ui/Badge';
import { StatCard } from '@/components/ui/StatCard';
import { fmtEGP } from '@/lib/money';
import { fmtDate } from '@/lib/dates';
import { Ident } from '@/components/ui/Ident';
import { DateText } from '@/components/Unit';

export default function MyInvoicesPage() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => { api('/api/patient/invoices').then(r => setRows(listOf(r))).catch(() => {}); }, []);

  const due = rows.reduce((s: number, i: any) => s + (i.balanceMinor ?? 0), 0);

  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4">
        {/* money still owed is a queue and takes red while it is there; a zero
            is a fact and reads in plain ink, like every other closed figure */}
        <StatCard label="مطلوب سداده" value={due ? fmtEGP(due) : '—'} tone={due ? 'text-red-600' : undefined} />
        <StatCard label="عدد الفواتير" value={rows.length} />
      </div>
      <h1 className="mb-6 text-xl font-extrabold">فواتيري</h1>
      <div className="card card-body p-0">
        <Table cols={['الرقم', 'العيادة', 'التاريخ', 'الإجمالي', 'الحالة']} rows={rows}
          headClasses={['', 'hidden sm:table-cell', 'hidden sm:table-cell', '', '']}
          render={i => {
            const s = statusBadge(i.status);
            return [
              <td key="n" className="td font-mono text-xs">
                <Ident>{i.number}</Ident>
                {/* the phone keeps the date under the number rather than a whole
                    column: three columns fit 390, four push the state off the edge */}
                <div className="mt-0.5 font-sans text-[10px] text-slate-500 sm:hidden"><DateText value={i.issuedAt} /></div>
              </td>,
              <td key="c" className="td hidden font-semibold sm:table-cell">{i.clinic}</td>,
              <td key="d" className="td hidden whitespace-nowrap text-xs text-slate-500 sm:table-cell"><DateText value={i.issuedAt} /></td>,
              <td key="t" className="td whitespace-nowrap font-mono font-bold">{fmtEGP(i.totalMinor)}</td>,
              <td key="s" className="td"><Badge tone={s.tone} shape={s.shape}>{s.label}</Badge></td>,
            ];
          }} />
      </div>
    </>
  );
}
