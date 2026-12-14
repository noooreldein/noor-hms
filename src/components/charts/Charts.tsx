'use client';
import { fmtInt } from '@/lib/format';
/** Professional, dependency-free charts — CSS bars + uniform-scale SVG. RTL-safe. */

export function BarChart({ data, height = 220, color = 'bg-primary-600' }: {
  data: { label: string; value: number }[];
  height?: number;
  color?: string;
}) {
  if (!data.length) return <div className="py-8 text-center text-sm text-slate-400">لا بيانات بعد</div>;
  const max = Math.max(...data.map(d => d.value), 1);
  return (
    <div className="flex items-end gap-2 overflow-x-auto pb-1" style={{ height }}>
      {data.map((d, i) => {
        const h = Math.max((d.value / max) * 100, d.value > 0 ? 4 : 0);
        return (
          <div key={i} className="flex min-w-11 grow flex-col items-center justify-end gap-1.5" style={{ height: '100%' }}>
            <span className="text-[11px] font-bold text-slate-700 tabular-nums">{d.value > 0 ? fmtInt(d.value) : ''}</span>
            <div className={`w-full max-w-14 rounded-t-lg ${color} transition-all duration-500`}
              style={{ height: `${h}%`, minHeight: d.value > 0 ? 6 : 0, opacity: 0.85 }} />
            <span className="line-clamp-1 max-w-16 text-[10px] text-slate-500">{d.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function LineChart({ data, height = 220 }: { data: { label: string; value: number }[]; height?: number }) {
  if (data.length < 2) return <div className="py-8 text-center text-sm text-slate-400">بيانات أكثر مطلوبة للرسم</div>;
  const W = 600, H = 240, PL = 26, PB = 28, PT = 16;
  const innerW = W - PL * 2, innerH = H - PB - PT;
  const max = Math.max(...data.map(d => d.value), 1);
  const x = (i: number) => PL + (i / (data.length - 1)) * innerW;
  const y = (v: number) => PT + innerH - (v / max) * innerH;
  const pts = data.map((d, i) => `${x(i)},${y(d.value)}`).join(' ');
  const gridYs = [0, 0.5, 1];

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={height} role="img">
      <defs>
        <linearGradient id="lgArea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" style={{ stopColor: 'var(--accent-600)' }} stopOpacity="0.25" />
          <stop offset="100%" style={{ stopColor: 'var(--accent-600)' }} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {gridYs.map(g => (
        <line key={g} x1={PL} x2={W - PL} y1={PT + innerH * g} y2={PT + innerH * g}
          style={{ stroke: 'var(--chart-grid, rgb(var(--line)))' }} strokeWidth="1" strokeDasharray={g === 1 ? '0' : '4 4'} />
      ))}
      <polygon points={`${PL},${PT + innerH} ${pts} ${W - PL},${PT + innerH}`} fill="url(#lgArea)" />
      <polyline points={pts} fill="none" style={{ stroke: 'var(--accent-600)' }} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {data.map((d, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(d.value)} r="4" style={{ fill: 'var(--chart-point-fill, rgb(var(--card)))', stroke: 'var(--accent-600)' }} strokeWidth="2.5" />
          {d.value > 0 && (
            <text x={x(i)} y={y(d.value) - 10} fontSize="12" fontWeight="700" textAnchor="middle" style={{ fill: 'var(--chart-ink, rgb(var(--ink)))' }}>
              {fmtInt(d.value)}
            </text>
          )}
          <text x={x(i)} y={H - 8} fontSize="12" style={{ fill: 'var(--chart-muted, rgb(var(--soft)))' }} direction="ltr"
            textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'}>{d.label}</text>
        </g>
      ))}
    </svg>
  );
}

// Series colours are tokens too (src/app/globals.css): a chart's job is telling
// seven categories apart, which is a different problem from the product's accent.
const PALETTE = [
  'rgb(var(--series-1))', 'rgb(var(--series-2))', 'rgb(var(--series-3))',
  'rgb(var(--series-4))', 'rgb(var(--series-5))', 'rgb(var(--series-6))',
  'rgb(var(--series-7))',
];

export function DonutChart({ data, size = 170 }: { data: { label: string; value: number }[]; size?: number }) {
  const items = data.filter(d => d.value > 0);
  const total = items.reduce((s, d) => s + d.value, 0);
  if (!total) return <div className="py-8 text-center text-sm text-slate-400">لا بيانات بعد</div>;
  const R = 38, C = 2 * Math.PI * R;
  let offset = 0;
  const arcs = items.map((d, i) => {
    const frac = d.value / total;
    const el = (
      <circle key={i} cx="50" cy="50" r={R} fill="none" stroke={PALETTE[i % PALETTE.length]}
        strokeWidth="14" strokeLinecap="butt"
        strokeDasharray={`${Math.max(frac * C - 1.5, 0.5)} ${C}`} strokeDashoffset={-offset}
        transform="rotate(-90 50 50)" />
    );
    offset += frac * C;
    return el;
  });

  return (
    <div className="flex flex-wrap items-center justify-center gap-6">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" width={size} height={size}>{arcs}</svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-extrabold tabular-nums">{fmtInt(total)}</span>
          <span className="text-[10px] text-slate-500">الإجمالي</span>
        </div>
      </div>
      <div className="space-y-1.5">
        {items.map((d, i) => (
          <div key={i} className="flex items-center gap-2 text-xs">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} />
            <span className="text-slate-600">{d.label}</span>
            <span className="font-bold tabular-nums">{fmtInt(d.value)}</span>
            <span className="text-slate-400">({Math.round(d.value / total * 100)}%)</span>
          </div>
        ))}
      </div>
    </div>
  );
}
