'use client';
/** Dependency-free SVG charts (RTL-safe). */

export function BarChart({ data, height = 190 }: { data: { label: string; value: number }[]; height?: number }) {
  if (!data.length) return null;
  const max = Math.max(...data.map(d => d.value), 1);
  const W = 100 / data.length;
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" style={{ width: '100%', height }}>
      {data.map((d, i) => {
        const h = (d.value / max) * (height - 40);
        return (
          <g key={i}>
            <rect x={i * W + W * 0.2} y={height - 22 - h} width={W * 0.6} height={h} rx="1.5" fill="#4f46e5" opacity="0.85" />
            <text x={i * W + W / 2} y={height - 7} fontSize="8" textAnchor="middle" fill="#94a3b8">{d.label}</text>
            {d.value > 0 && <text x={i * W + W / 2} y={height - 27 - h} fontSize="8" textAnchor="middle" fill="#0f172a" fontWeight="600">{d.value}</text>}
          </g>
        );
      })}
    </svg>
  );
}

export function LineChart({ data, height = 190 }: { data: { label: string; value: number }[]; height?: number }) {
  if (data.length < 2) return null;
  const max = Math.max(...data.map(d => d.value), 1);
  const W = 100, H = height - 30;
  const x = (i: number) => (i / (data.length - 1)) * W;
  const y = (v: number) => H - (v / max) * H;
  const pts = data.map((d, i) => `${x(i)},${y(d.value)}`).join(' ');
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" style={{ width: '100%', height }}>
      <polygon points={`0,${H} ${pts} ${W},${H}`} fill="#4f46e5" opacity="0.12" />
      <polyline points={pts} fill="none" stroke="#4f46e5" strokeWidth="0.8" />
      {data.map((d, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(d.value)} r="1" fill="#4f46e5" />
          <text x={x(i)} y={height - 5} fontSize="7" textAnchor="middle" fill="#94a3b8">{d.label}</text>
        </g>
      ))}
    </svg>
  );
}

export function DonutChart({ data, size = 150 }: { data: { label: string; value: number }[]; size?: number }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (!total) return null;
  const R = 40, C = 2 * Math.PI * R;
  const palette = ['#4f46e5', '#16a34a', '#d97706', '#dc2626', '#2563eb', '#7c3aed'];
  let offset = 0;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg viewBox="0 0 100 100" style={{ width: size, height: size }}>
        {data.map((d, i) => {
          const frac = d.value / total;
          const el = (
            <circle key={i} cx="50" cy="50" r={R} fill="none" stroke={palette[i % palette.length]}
              strokeWidth="16" strokeDasharray={`${frac * C} ${C}`} strokeDashoffset={-offset}
              transform="rotate(-90 50 50)" />
          );
          offset += frac * C;
          return el;
        })}
        <text x="50" y="50" textAnchor="middle" dy="3" fontSize="10" fontWeight="700" fill="#0f172a">{total.toLocaleString()}</text>
      </svg>
      <div className="flex flex-col gap-1.5">
        {data.map((d, i) => (
          <div key={i} className="flex items-center gap-2 text-xs">
            <span className="h-2.5 w-2.5 rounded" style={{ background: palette[i % palette.length] }} />
            <span>{d.label}</span>
            <span className="font-mono text-slate-500">{d.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
