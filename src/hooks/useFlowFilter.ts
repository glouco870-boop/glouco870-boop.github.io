import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFinance } from '@/store/finance';
import { currentMonth, monthKey } from '@/domain/dates';
import type { FlowFilterState } from '@/components/FlowFilters';
import type { Transaction } from '@/domain/types';

export function useFlowFilter(kind: 'income' | 'expense') {
  const [params] = useSearchParams();
  const [filter, setFilter] = useState<FlowFilterState>({
    month: params.get('mes') ?? currentMonth(),
    categoryId: params.get('categoria') ?? '',
    status: 'all',
    search: '',
  });
  const transactions = useFinance((s) => s.transactions);
  const items = useMemo(() => {
    const q = filter.search.trim().toLowerCase();
    return transactions.filter(
      (t: Transaction) =>
        t.kind === kind &&
        (filter.month === 'all' || monthKey(t.date) === filter.month) &&
        (!filter.categoryId || (filter.categoryId === '__none' ? !t.category_id : t.category_id === filter.categoryId)) &&
        (filter.status === 'all' || t.status === filter.status) &&
        (!q || t.description.toLowerCase().includes(q) || (t.notes ?? '').toLowerCase().includes(q)),
    );
  }, [transactions, kind, filter]);
  const total = items.reduce((a, t) => a + t.amount_cents, 0);
  const paid = items.filter((t) => t.status === 'paid').reduce((a, t) => a + t.amount_cents, 0);
  return { filter, setFilter, items, total, paid, pending: total - paid };
}
