export function StatCard({ label, value, sub, icon, tone = 'text-slate-900' }: {
  label: string; value: React.ReactNode; sub?: string; icon?: string; tone?: string;
}) {
  return (
    <div className="kpi group flex items-start gap-3.5 transition hover:-translate-y-0.5 hover:shadow-md">
      {icon && (
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-xl transition group-hover:scale-105">
          {icon}
        </div>
      )}
      <div className="min-w-0">
        <div className="text-xs font-semibold text-slate-500">{label}</div>
        <div className={`mt-1 whitespace-nowrap text-lg font-extrabold sm:text-2xl ${tone}`}>{value}</div>
        {sub && <div className="mt-0.5 text-[11.5px] text-slate-500">{sub}</div>}
      </div>
    </div>
  );
}
