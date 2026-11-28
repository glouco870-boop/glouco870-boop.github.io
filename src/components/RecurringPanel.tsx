import { CalendarX2, Play, Repeat } from 'lucide-react';
import { useMemo } from 'react';
import { useFinance } from '@/store/finance';
import { addDaysISO, formatDate, formatDateShort, monthEnd, todayISO, currentMonth } from '@/domain/dates';
import { nextOccurrence, pendingOccurrences, recurringTemplates } from '@/domain/recurrence';
import { RECURRENCE_LABEL } from '@/domain/types';
import { Badge, Button, Card, CardHeader, EmptyState } from '@/components/ui';
import { CategoryIcon, Money } from '@/components/ui/finance';
import { confirm, toast } from '@/components/ui/feedback';
import { openEntry } from '@/components/forms/EntryModal';

/** Modelos recorrentes + ocorrências previstas aguardando lançamento manual. */
export function RecurringPanel({ kind }: { kind: 'income' | 'expense' }) {
  const { transactions, categories, saveTransaction } = useFinance();
  const today = todayISO();
  const templates = useMemo(() => recurringTemplates(transactions).filter((t) => t.kind === kind), [transactions, kind]);
  const pending = useMemo(
    () => pendingOccurrences(transactions, addDaysISO(today, -90), monthEnd(currentMonth())).filter((o) => o.template.kind === kind),
    [transactions, kind, today],
  );

  async function stop(id: string) {
    const tpl = transactions.find((t) => t.id === id)!;
    if (!(await confirm({ title: 'Encerrar recorrência', message: `“${tpl.description}” não terá mais ocorrências previstas a partir de amanhã. Os lançamentos já registrados são mantidos.`, confirmLabel: 'Encerrar' }))) return;
    const { id: _id, household_id: _h, created_at: _c, updated_at: _u, created_by: _b, ...draft } = tpl;
    const res = await saveTransaction({ ...draft, recurrence_end: today < tpl.date ? tpl.date : today }, id);
    res.ok ? toast.success('Recorrência encerrada.') : toast.error(res.errors[0]);
  }

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <CardHeader title="Aguardando lançamento" subtitle="Ocorrências previstas até o fim do mês (inclui atrasadas). Nada é lançado automaticamente." />
        {pending.length ? (
          <ul className="divide-y divide-line/70">
            {pending.map((o) => {
              const cat = categories.find((c) => c.id === o.template.category_id);
              const late = o.date < today;
              return (
                <li key={o.key} className="flex items-center gap-3 px-5 py-3">
                  <CategoryIcon category={cat} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{o.template.description}</p>
                    <p className="text-xs text-muted">{formatDate(o.date)} · {RECURRENCE_LABEL[o.template.recurrence]}</p>
                  </div>
                  {late && <Badge tone="neg">Atrasada</Badge>}
                  <Money cents={o.template.amount_cents} className="w-24 text-right text-sm font-medium" />
                  <Button size="sm" variant="secondary" icon={<Play className="size-3.5" />} onClick={() => openEntry({ kind, occurrence: o })}>Lançar</Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-5 pb-5 text-sm text-muted">Nenhuma ocorrência pendente.</p>
        )}
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title={kind === 'income' ? 'Receitas recorrentes' : 'Despesas recorrentes'} subtitle={`${templates.length} cadastrada(s)`} />
        {templates.length ? (
          <ul className="divide-y divide-line/70">
            {templates.map((t) => {
              const next = nextOccurrence(t, today);
              const cat = categories.find((c) => c.id === t.category_id);
              return (
                <li key={t.id} className="flex items-center gap-3 px-5 py-3">
                  <CategoryIcon category={cat} />
                  <button className="min-w-0 flex-1 text-left" onClick={() => openEntry({ kind, editing: t })}>
                    <p className="truncate text-sm font-medium">{t.description}</p>
                    <p className="text-xs text-muted">
                      {RECURRENCE_LABEL[t.recurrence]} · desde {formatDateShort(t.date)}
                      {t.recurrence_end ? ` · até ${formatDate(t.recurrence_end)}` : ''}
                      {next ? ` · próxima ${formatDateShort(next)}` : ' · encerrada'}
                    </p>
                  </button>
                  <Money cents={t.amount_cents} className="text-sm font-medium" />
                  {next && (
                    <button aria-label="Encerrar recorrência" title="Encerrar recorrência" onClick={() => stop(t.id)} className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-ink">
                      <CalendarX2 className="size-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={<Repeat className="size-5" />} title="Nenhum lançamento recorrente" description="Ao cadastrar, escolha “Recorrente” para salário, aluguel, assinaturas e outras contas que se repetem." />
        )}
      </Card>
    </div>
  );
}
