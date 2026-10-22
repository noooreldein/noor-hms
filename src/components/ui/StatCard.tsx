export function StatCard({ label, value, sub, tone = 'text-slate-900' }: {
  label: string; value: React.ReactNode; sub?: string; tone?: string;
}) {
  return (
    <div className="kpi">
      <div className="text-xs font-semibold text-slate-500">{label}</div>
      <div className={`mt-1.5 text-2xl font-extrabold ${tone}`}>{value}</div>
      {sub && <div className="mt-0.5 text-[11.5px] text-slate-500">{sub}</div>}
    </div>
  );
}
