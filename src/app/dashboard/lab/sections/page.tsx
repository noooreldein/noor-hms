'use client';
/**
 * The lab's sections, in its own words.
 *
 * The code stays English because instruments and interfaces speak it; the name is
 * Arabic because the bench does. A lab that opens a هرمونات section adds it here.
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, listOf } from '@/lib/client';

interface Section { id: string; code: string; nameAr: string; sortOrder: number }

export default function SectionsPage() {
  const [sections, setSections] = useState<Section[] | null>(null);
  const [nameAr, setNameAr] = useState('');
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(() => {
    api('/api/lab/sections').then(res => setSections((res as any)?.sections ?? listOf<Section>(res))).catch(() => setSections([]));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setNote('');
    try {
      await api('/api/lab/sections', { method: 'POST', body: { nameAr, code } });
      setNameAr(''); setCode('');
      load();
    } catch (err: any) {
      setNote(err?.message ?? 'مش قادر أضيف القسم');
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold">أقسام المعمل</h1>
        <Link href="/dashboard/lab/worklist" className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-soft">رجوع</Link>
      </div>

      <form onSubmit={add} className="mb-4 grid gap-2 rounded-2xl border border-line bg-surface p-3 sm:grid-cols-[1fr_1fr_auto]">
        <input value={nameAr} onChange={e => setNameAr(e.target.value)} placeholder="اسم القسم بالعربي — هرمونات"
          className="rounded-xl border border-line bg-canvas px-3 py-2 text-sm" />
        <input value={code} onChange={e => setCode(e.target.value)} placeholder="الكود — HORMONES" dir="ltr"
          className="rounded-xl border border-line bg-canvas px-3 py-2 font-mono text-sm" />
        <button type="submit" className="btn-primary btn-sm px-4">أضف قسم</button>
      </form>
      {note && <div className="mb-3 text-xs font-bold text-bad-ink">{note}</div>}

      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        {(sections ?? []).map(s => (
          <div key={s.id} className="flex items-center justify-between border-t border-line px-3 py-2.5 first:border-t-0">
            <span className="text-sm font-bold text-ink">{s.nameAr}</span>
            <span dir="ltr" className="font-mono text-xs text-soft">{s.code}</span>
          </div>
        ))}
        {sections && !sections.length && <div className="py-8 text-center text-sm text-soft">مفيش أقسام مسجّلة</div>}
      </div>
    </div>
  );
}
