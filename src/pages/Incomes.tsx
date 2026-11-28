import { Plus, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useFinance } from '@/store/finance';
import { useFlowFilter } from '@/hooks/useFlowFilter';
import { Button, Card, EmptyState, PageHeader } from '@/components/ui';
import { Money } from '@/components/ui/finance';
import { FlowFilters } from '@/components/FlowFilters';
import { TransactionList } from '@/components/TransactionList';
import { RecurringPanel } from '@/components/RecurringPanel';
import { Tabs } from '@/components/Tabs';
import { openEntry } from '@/components/forms/EntryModal';
import { recurringTemplates } from '@/domain/recurrence';

export default function Incomes() {
  const allCategories = useFinance((s) => s.categories);
  const categories = useMemo(() => allCategories.filter((c) => c.kind === 'income'), [allCategories]);
  const transactions = useFinance((s) => s.transactions);
  const { filter, setFilter, items, total, paid, pending } = useFlowFilter('income');
  const [tab, setTab] = useState<'history' | 'recurring'>('history');
  const recurringCount = recurringTemplates(transactions).filter((t) => t.kind === 'income').length;

  return (
    <>
      <PageHeader
        title="Receitas"
        description="Salários, rendas extras, freelances e outros recebimentos."
        actions={<Button icon={<Plus className="size-4" />} onClick={() => openEntry({ kind: 'income' })}>Nova receita</Button>}
      />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'history', label: 'Histórico' }, { value: 'recurring', label: 'Recorrentes', count: recurringCount }]} />
      <div className="mt-5">
        {tab === 'recurring' ? (
          <RecurringPanel kind="income" />
        ) : (
          <div className="space-y-4">
            <FlowFilters value={filter} onChange={setFilter} categories={categories} statusLabels={['Recebidas', 'A receber']} />
            <div className="grid grid-cols-3 gap-3">
              <Stat label="Total" value={total} />
              <Stat label="Recebido" value={paid} />
              <Stat label="A receber" value={pending} />
            </div>
            <Card className="overflow-hidden">
              <TransactionList
                items={items}
                emptyState={<EmptyState icon={<TrendingUp className="size-5" />} title="Nenhuma receita encontrada" description="Ajuste os filtros ou cadastre uma nova receita." action={<Button variant="secondary" onClick={() => openEntry({ kind: 'income' })}>Nova receita</Button>} />}
              />
            </Card>
          </div>
        )}
      </div>
    </>
  );
}

export const Stat = ({ label, value, tone }: { label: string; value: number; tone?: 'neg' | 'pos' }) => (
  <Card className="px-4 py-3">
    <p className="text-xs text-muted">{label}</p>
    <Money cents={value} tone={tone ?? 'none'} className="mt-0.5 block text-base font-semibold sm:text-lg" />
  </Card>
);
