import { CalendarDays, ChevronLeft, ChevronRight, Layers, Plus, ScanLine, TrendingDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFinance } from '@/store/finance';
import { useFlowFilter } from '@/hooks/useFlowFilter';
import { addDaysISO, currentMonth, formatDate, formatDateShort, formatMonth, formatWeekday, monthEnd, monthStart, shiftMonth, todayISO, type MonthKey } from '@/domain/dates';
import { pendingOccurrences, recurringTemplates, type VirtualOccurrence } from '@/domain/recurrence';
import { upcomingBills } from '@/domain/planning';
import { formatMoney } from '@/domain/money';
import type { Transaction } from '@/domain/types';
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, Progress, cn } from '@/components/ui';
import { CategoryIcon, Money } from '@/components/ui/finance';
import { toast } from '@/components/ui/feedback';
import { FlowFilters } from '@/components/FlowFilters';
import { TransactionList, deleteWithConfirm } from '@/components/TransactionList';
import { RecurringPanel } from '@/components/RecurringPanel';
import { Tabs } from '@/components/Tabs';
import { openEntry } from '@/components/forms/EntryModal';
import { startReceiptScan } from '@/components/forms/ScanReceiptModal';
import { Stat } from './Incomes';

type Tab = 'list' | 'due' | 'calendar' | 'recurring' | 'installments' | 'history';

export default function Expenses() {
  const [params] = useSearchParams();
  const allCategories = useFinance((s) => s.categories);
  const transactions = useFinance((s) => s.transactions);
  const categories = useMemo(() => allCategories.filter((c) => c.kind === 'expense'), [allCategories]);
  const { filter, setFilter, items, total, paid, pending } = useFlowFilter('expense');
  const [tab, setTab] = useState<Tab>(params.get('aba') === 'vencimentos' ? 'due' : 'list');
  const bills = useMemo(() => upcomingBills(transactions, 7), [transactions]);
  const recurringCount = recurringTemplates(transactions).filter((t) => t.kind === 'expense').length;
  const groups = new Set(transactions.filter((t) => t.installment_group).map((t) => t.installment_group)).size;

  return (
    <>
      <PageHeader
        title="Despesas"
        description="Contas fixas, gastos do dia a dia, recorrências e parcelamentos."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" icon={<ScanLine className="size-4" />} onClick={startReceiptScan}>Escanear nota</Button>
            <Button icon={<Plus className="size-4" />} onClick={() => openEntry({ kind: 'expense' })}>Nova despesa</Button>
          </div>
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'list', label: 'Lançamentos' },
          { value: 'due', label: 'Vencimentos', count: bills.length },
          { value: 'calendar', label: 'Calendário' },
          { value: 'recurring', label: 'Recorrentes', count: recurringCount },
          { value: 'installments', label: 'Parcelamentos', count: groups },
          { value: 'history', label: 'Pagamentos' },
        ]}
      />
      <div className="mt-5">
        {tab === 'list' && (
          <div className="space-y-4">
            <FlowFilters value={filter} onChange={setFilter} categories={categories} statusLabels={['Pagas', 'Pendentes']} />
            <div className="grid grid-cols-3 gap-3">
              <Stat label="Total" value={total} />
              <Stat label="Pago" value={paid} />
              <Stat label="Pendente" value={pending} />
            </div>
            <Card className="overflow-hidden">
              <TransactionList
                items={items}
                emptyState={<EmptyState icon={<TrendingDown className="size-5" />} title="Nenhuma despesa encontrada" description="Ajuste os filtros ou cadastre uma nova despesa." action={<Button variant="secondary" onClick={() => openEntry({ kind: 'expense' })}>Nova despesa</Button>} />}
              />
            </Card>
          </div>
        )}
        {tab === 'due' && <DuePanel />}
        {tab === 'calendar' && <CalendarPanel />}
        {tab === 'recurring' && <RecurringPanel kind="expense" />}
        {tab === 'installments' && <InstallmentsPanel />}
        {tab === 'history' && <PaymentHistory />}
      </div>
    </>
  );
}

// ───────────────────────────── Vencimentos ─────────────────────────────
function DuePanel() {
  const { transactions, categories, setTransactionStatus } = useFinance();
  const [horizon, setHorizon] = useState(7);
  const bills = useMemo(() => upcomingBills(transactions, horizon), [transactions, horizon]);
  const overdue = bills.filter((b) => b.daysUntil < 0);
  const upcoming = bills.filter((b) => b.daysUntil >= 0);

  const pay = async (tx: Transaction) => {
    const r = await setTransactionStatus(tx.id, 'paid');
    r.ok ? toast.success(`“${tx.description}” marcada como paga.`) : toast.error(r.errors[0]);
  };

  const Section = ({ title, list, tone }: { title: string; list: typeof bills; tone: 'neg' | 'warn' }) => (
    <Card className="overflow-hidden">
      <CardHeader title={title} subtitle={`${list.length} conta(s) · ${formatMoney(list.reduce((a, b) => a + b.amount, 0))}`} />
      {list.length ? (
        <ul className="divide-y divide-line/70">
          {list.map((b) => (
            <li key={b.key} className="flex items-center gap-3 px-5 py-3">
              <CategoryIcon category={categories.find((c) => c.id === b.categoryId)} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{b.description}</p>
                <p className="text-xs text-muted">
                  {formatDate(b.date)} ·{' '}
                  {b.daysUntil < 0 ? `${-b.daysUntil} dia(s) de atraso` : b.daysUntil === 0 ? 'vence hoje' : `em ${b.daysUntil} dia(s)`}
                  {b.occurrence ? ' · recorrente, ainda não lançada' : ''}
                </p>
              </div>
              <Badge tone={tone}>{b.daysUntil < 0 ? 'Atrasada' : b.daysUntil <= 2 ? 'Urgente' : 'Em breve'}</Badge>
              <Money cents={b.amount} className="w-24 text-right text-sm font-medium" />
              {b.tx ? (
                <Button size="sm" variant="secondary" onClick={() => pay(b.tx!)}>Pagar</Button>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => openEntry({ kind: 'expense', occurrence: b.occurrence })}>Lançar</Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 pb-5 text-sm text-muted">Nada por aqui.</p>
      )}
    </Card>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm text-muted">
        Mostrar próximos
        {[7, 15, 30].map((d) => (
          <button key={d} onClick={() => setHorizon(d)} className={cn('rounded-md px-2 py-1 text-[13px]', horizon === d ? 'bg-brand-soft font-medium text-brand' : 'hover:bg-subtle')}>{d} dias</button>
        ))}
      </div>
      {overdue.length > 0 && <Section title="Atrasadas" list={overdue} tone="neg" />}
      <Section title={`Vencendo nos próximos ${horizon} dias`} list={upcoming} tone="warn" />
    </div>
  );
}

// ───────────────────────────── Calendário ─────────────────────────────
function CalendarPanel() {
  const { transactions, categories } = useFinance();
  const [month, setMonth] = useState<MonthKey>(currentMonth());
  const [selected, setSelected] = useState<string>(todayISO());
  const today = todayISO();

  const byDay = useMemo(() => {
    type DayItem = { label: string; amount: number; state: 'paid' | 'pending' | 'forecast'; tx?: Transaction; occ?: VirtualOccurrence; categoryId: string | null };
    const map = new Map<string, DayItem[]>();
    const from = monthStart(month);
    const to = monthEnd(month);
    const push = (d: string, v: DayItem) => map.set(d, [...(map.get(d) ?? []), v]);
    for (const t of transactions) if (t.kind === 'expense' && t.date >= from && t.date <= to) push(t.date, { label: t.description, amount: t.amount_cents, state: t.status, tx: t, categoryId: t.category_id });
    for (const o of pendingOccurrences(transactions, from, to)) if (o.template.kind === 'expense') push(o.date, { label: o.template.description, amount: o.template.amount_cents, state: 'forecast', occ: o, categoryId: o.template.category_id });
    return map;
  }, [transactions, month]);

  const firstDow = new Date(`${monthStart(month)}T12:00:00`).getDay();
  const days: (string | null)[] = [...Array(firstDow).fill(null)];
  for (let d = monthStart(month); d <= monthEnd(month); d = addDaysISO(d, 1)) days.push(d);
  while (days.length % 7) days.push(null);
  const dayItems = byDay.get(selected) ?? [];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.6fr_1fr]">
      <Card className="p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-[15px] font-semibold">{formatMonth(month)}</h3>
          <div className="flex gap-1">
            <button aria-label="Mês anterior" onClick={() => setMonth(shiftMonth(month, -1))} className="flex size-8 items-center justify-center rounded-lg hover:bg-subtle"><ChevronLeft className="size-4" /></button>
            <button aria-label="Próximo mês" onClick={() => setMonth(shiftMonth(month, 1))} className="flex size-8 items-center justify-center rounded-lg hover:bg-subtle"><ChevronRight className="size-4" /></button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-muted">
          {['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map((d) => <div key={d} className="py-1">{d}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {days.map((d, i) => {
            if (!d) return <div key={i} />;
            const list = byDay.get(d) ?? [];
            const sumDay = list.reduce((a, x) => a + x.amount, 0);
            const hasPending = list.some((x) => x.state !== 'paid');
            const late = hasPending && d < today;
            return (
              <button
                key={d}
                onClick={() => setSelected(d)}
                className={cn(
                  'flex aspect-square flex-col items-center justify-start gap-0.5 rounded-lg p-1 text-xs transition-colors sm:aspect-[1.1] sm:p-1.5',
                  selected === d ? 'bg-brand-soft ring-1 ring-brand-line' : 'hover:bg-subtle',
                  d === today && 'font-semibold',
                )}
              >
                <span className={cn('flex size-6 items-center justify-center rounded-full', d === today && 'bg-brand text-white')}>{Number(d.slice(8))}</span>
                {list.length > 0 && (
                  <>
                    <span className={cn('size-1.5 rounded-full', late ? 'bg-neg' : hasPending ? 'bg-warn' : 'bg-pos')} />
                    <span className="num hidden text-[10px] text-muted sm:block">{formatMoney(sumDay).replace('R$', '').trim()}</span>
                  </>
                )}
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap gap-4 text-xs text-muted">
          <span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-pos" /> Pago</span>
          <span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-warn" /> Pendente ou previsto</span>
          <span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-neg" /> Atrasado</span>
        </div>
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title={formatDateShort(selected)} subtitle={formatWeekday(selected)} />
        {dayItems.length ? (
          <ul className="divide-y divide-line/70">
            {dayItems.map((x, i) => (
              <li key={i} className="flex items-center gap-3 px-5 py-3">
                <CategoryIcon category={categories.find((c) => c.id === x.categoryId)} size="sm" />
                <button className="min-w-0 flex-1 text-left" onClick={() => (x.tx ? openEntry({ kind: 'expense', editing: x.tx }) : openEntry({ kind: 'expense', occurrence: x.occ }))}>
                  <p className="truncate text-sm">{x.label}</p>
                  <p className="text-xs text-muted">{x.state === 'paid' ? 'Paga' : x.state === 'pending' ? 'Pendente' : 'Prevista (clique para lançar)'}</p>
                </button>
                <Money cents={x.amount} className="text-sm font-medium" />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<CalendarDays className="size-5" />} title="Sem despesas neste dia" />
        )}
      </Card>
    </div>
  );
}

// ───────────────────────────── Parcelamentos ─────────────────────────────
function InstallmentsPanel() {
  const { transactions, categories } = useFinance();
  const today = todayISO();
  const groups = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const t of transactions) if (t.installment_group) map.set(t.installment_group, [...(map.get(t.installment_group) ?? []), t]);
    return [...map.entries()]
      .map(([id, list]) => {
        const sorted = list.sort((a, b) => (a.installment_number ?? 0) - (b.installment_number ?? 0));
        const total = sorted.reduce((a, t) => a + t.amount_cents, 0);
        const paidList = sorted.filter((t) => t.status === 'paid');
        const next = sorted.find((t) => t.status === 'pending');
        return { id, list: sorted, name: sorted[0].description.replace(/\s*\(\d+\/\d+\)$/, ''), total, paid: paidList.reduce((a, t) => a + t.amount_cents, 0), paidCount: paidList.length, next, count: sorted[0].installment_total ?? sorted.length };
      })
      .sort((a, b) => Number(!a.next) - Number(!b.next) || (a.next?.date ?? '').localeCompare(b.next?.date ?? ''));
  }, [transactions]);

  if (!groups.length)
    return (
      <Card>
        <EmptyState icon={<Layers className="size-5" />} title="Nenhum parcelamento" description="Ao cadastrar uma despesa, escolha “Parcelada” e informe o número de parcelas." action={<Button variant="secondary" onClick={() => openEntry({ kind: 'expense' })}>Nova despesa</Button>} />
      </Card>
    );

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {groups.map((g) => (
        <Card key={g.id} className="p-5">
          <div className="flex items-start gap-3">
            <CategoryIcon category={categories.find((c) => c.id === g.list[0].category_id)} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{g.name}</p>
              <p className="text-xs text-muted">{g.count}× · total {formatMoney(g.total)}</p>
            </div>
            {g.next ? <Badge tone={g.next.date < today ? 'neg' : 'warn'}>{g.paidCount}/{g.count} pagas</Badge> : <Badge tone="pos">Quitado</Badge>}
          </div>
          <Progress value={(g.paid / g.total) * 100} className="mt-4" tone={g.next ? 'brand' : 'pos'} />
          <div className="mt-2 flex justify-between text-xs text-muted">
            <span>Pago {formatMoney(g.paid)}</span>
            <span>Restante {formatMoney(g.total - g.paid)}</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {g.list.map((t) => (
              <button
                key={t.id}
                title={`${t.installment_number}ª — ${formatDate(t.date)} — ${formatMoney(t.amount_cents)}`}
                onClick={() => openEntry({ kind: 'expense', editing: t })}
                className={cn('h-7 min-w-7 rounded-md px-1.5 text-[11px] font-medium', t.status === 'paid' ? 'bg-pos-soft text-pos' : t.date < today ? 'bg-neg-soft text-neg' : 'bg-subtle text-ink-2')}
              >
                {t.installment_number}
              </button>
            ))}
          </div>
          {g.next && <p className="mt-3 text-xs text-muted">Próxima: {formatDate(g.next.date)} · {formatMoney(g.next.amount_cents)}</p>}
          <div className="mt-3 flex justify-end">
            <button onClick={() => deleteWithConfirm(g.list[0])} className="text-xs text-muted hover:text-neg">Excluir parcelamento</button>
          </div>
        </Card>
      ))}
    </div>
  );
}

// ───────────────────────────── Histórico de pagamentos ─────────────────────────────
function PaymentHistory() {
  const transactions = useFinance((s) => s.transactions);
  const [month, setMonth] = useState<MonthKey | 'all'>('all');
  const paid = useMemo(() => transactions.filter((t) => t.kind === 'expense' && t.status === 'paid' && (month === 'all' || t.date.startsWith(month))), [transactions, month]);
  const months = useMemo(() => [...new Set(transactions.filter((t) => t.kind === 'expense' && t.status === 'paid').map((t) => t.date.slice(0, 7)))].sort().reverse(), [transactions]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <select value={month} onChange={(e) => setMonth(e.target.value)} className="h-10 rounded-lg border border-line bg-surface px-3 text-sm" aria-label="Mês">
          <option value="all">Todos os meses</option>
          {months.map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}
        </select>
        <p className="text-sm text-muted">{paid.length} pagamento(s) · <span className="num font-medium text-ink">{formatMoney(paid.reduce((a, t) => a + t.amount_cents, 0))}</span></p>
      </div>
      <Card className="overflow-hidden">
        <TransactionList items={paid} emptyState={<EmptyState icon={<TrendingDown className="size-5" />} title="Nenhum pagamento registrado" />} />
      </Card>
    </div>
  );
}
