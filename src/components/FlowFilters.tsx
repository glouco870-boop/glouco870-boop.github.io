import { Search } from 'lucide-react';
import type { Category } from '@/domain/types';
import { Input, Select } from '@/components/ui';
import { MonthPicker } from '@/components/ui/MonthPicker';
import { currentMonth, type MonthKey } from '@/domain/dates';

export interface FlowFilterState {
  month: MonthKey | 'all';
  categoryId: string;
  status: 'all' | 'paid' | 'pending';
  search: string;
}

export function FlowFilters({ value, onChange, categories, statusLabels }: { value: FlowFilterState; onChange: (v: FlowFilterState) => void; categories: Category[]; statusLabels: [string, string] }) {
  const set = (p: Partial<FlowFilterState>) => onChange({ ...value, ...p });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select className="w-auto min-w-36" value={value.month === 'all' ? 'all' : 'month'} onChange={(e) => set({ month: e.target.value === 'all' ? 'all' : currentMonth() })} aria-label="Período">
        <option value="month">Por mês</option>
        <option value="all">Todo o período</option>
      </Select>
      {value.month !== 'all' && <MonthPicker value={value.month} onChange={(m) => set({ month: m })} />}
      <Select className="w-auto min-w-40" value={value.categoryId} onChange={(e) => set({ categoryId: e.target.value })} aria-label="Categoria">
        <option value="">Todas as categorias</option>
        <option value="__none">Sem categoria</option>
        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </Select>
      <Select className="w-auto" value={value.status} onChange={(e) => set({ status: e.target.value as FlowFilterState['status'] })} aria-label="Status">
        <option value="all">Todos os status</option>
        <option value="paid">{statusLabels[0]}</option>
        <option value="pending">{statusLabels[1]}</option>
      </Select>
      <div className="relative min-w-44 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
        <Input value={value.search} onChange={(e) => set({ search: e.target.value })} placeholder="Buscar…" className="pl-9" aria-label="Buscar" />
      </div>
    </div>
  );
}
