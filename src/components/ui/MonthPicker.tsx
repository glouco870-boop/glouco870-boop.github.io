import { ChevronLeft, ChevronRight } from 'lucide-react';
import { currentMonth, formatMonth, shiftMonth, type MonthKey } from '@/domain/dates';

export function MonthPicker({ value, onChange }: { value: MonthKey; onChange: (m: MonthKey) => void }) {
  const isCurrent = value === currentMonth();
  return (
    <div className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface p-0.5">
      <button aria-label="Mês anterior" onClick={() => onChange(shiftMonth(value, -1))} className="flex size-8 items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-ink">
        <ChevronLeft className="size-4" />
      </button>
      <span className="min-w-36 px-1 text-center text-sm font-medium">{formatMonth(value)}</span>
      <button aria-label="Próximo mês" onClick={() => onChange(shiftMonth(value, 1))} className="flex size-8 items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-ink">
        <ChevronRight className="size-4" />
      </button>
      {!isCurrent && (
        <button onClick={() => onChange(currentMonth())} className="mr-1 rounded-md px-2 py-1 text-xs font-medium text-brand hover:bg-brand-soft">
          Hoje
        </button>
      )}
    </div>
  );
}
