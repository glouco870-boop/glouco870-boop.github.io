import { cn } from '@/components/ui';

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string; count?: number }[] }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div role="tablist" className="flex min-w-max gap-1 border-b border-line">
        {tabs.map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={value === t.value}
            onClick={() => onChange(t.value)}
            className={cn(
              '-mb-px flex h-10 items-center gap-1.5 border-b-2 px-3 text-sm transition-colors',
              value === t.value ? 'border-brand-600 font-medium text-ink' : 'border-transparent text-muted hover:text-ink',
            )}
          >
            {t.label}
            {t.count !== undefined && t.count > 0 && <span className="rounded-full bg-subtle px-1.5 text-[11px] text-ink-2">{t.count}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
