import { Ico } from '@/components/ui/Icon';
export function SearchBox({ value, onChange, placeholder = 'بحث...' }: {
  value: string; onChange: (v: string) => void; placeholder?: string;
}) {
  return (
    <div className="relative min-w-48 max-w-72 grow">
      <input className="inp ps-9" value={value} placeholder={placeholder}
        onChange={e => onChange(e.target.value)} />
      <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-soft"><Ico name="search" className="h-4 w-4" /></span>
    </div>
  );
}
