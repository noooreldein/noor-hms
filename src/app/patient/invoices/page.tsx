'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { Table } from '@/components/ui/Table';
import { Badge, statusBadge } from '@/components/ui/Badge';
import { StatCard } from '@/components/ui/StatCard';
import { fmtEGP } from '@/lib/money';
import { fmtDate } from '@/lib/dates';

export default function MyInvoicesPage() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => { api('/api/patient/invoices').then(setRows).catch(() => {}); }, []);

  const due = rows.filter(i => i.status === 'UNPAID').reduce((s, i) => s + i.total, 0);

  return (
    <>
      <div className="mb-5 grid gap-4 sm:grid-cols-2">
        <StatCard label="مطلوب سداده" value={fmtEGP(due)} tone={due ? 'text-red-600' : 'text-emerald-600'} />
        <StatCard label="عدد الفواتير" value={rows.length} />
      </div>
      <h1 className="mb-6 text-xl font-extrabold">فواتيري</h1>
      <div className="card card-body p-0">
        <Table cols={['الرقم', 'العيادة', 'التاريخ', 'الإجمالي', 'الحالة']} rows={rows}
          render={i => {
            const s = statusBadge(i.status);
            return [
              <td key="n" className="td font-mono text-xs">{i.number}</td>,
              <td key="c" className="td font-semibold">{i.clinic}</td>,
              <td key="d" className="td text-xs text-slate-500">{fmtDate(i.issuedAt)}</td>,
              <td key="t" className="td font-mono font-bold">{fmtEGP(i.total)}</td>,
              <td key="s" className="td"><Badge tone={s.tone}>{s.label}</Badge></td>,
            ];
          }} />
      </div>
    </>
  );
}
