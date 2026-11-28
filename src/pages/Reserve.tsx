import { ArrowDownLeft, ArrowUpRight, PiggyBank, Target } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { useFinance } from '@/store/finance';
import { useBalances } from '@/hooks/useFinanceView';
import { currentMonth, daysBetween, formatDate, lastMonths, monthKey, monthRange, todayISO } from '@/domain/dates';
import { monthlySeries } from '@/domain/summary';
import { centsToInput, formatMoney, formatPct, parseMoney } from '@/domain/money';
import { Button, Card, CardHeader, EmptyState, ErrorList, Field, Input, Modal, MoneyInput, PageHeader, Progress } from '@/components/ui';
import { toast } from '@/components/ui/feedback';
import { MonthlyBars, SERIES, TrendLines } from '@/components/charts';
import { TransactionList } from '@/components/TransactionList';
import { openEntry } from '@/components/forms/EntryModal';

export default function Reserve() {
  const { transactions, accounts, household } = useFinance();
  const { reserve } = useBalances();
  const [goalOpen, setGoalOpen] = useState(false);

  const movements = useMemo(() => transactions.filter((t) => t.kind === 'reserve_deposit' || t.kind === 'reserve_withdrawal'), [transactions]);
  const first = movements.reduce<string | null>((m, t) => (!m || t.date < m ? t.date : m), null);
  const months = useMemo(() => {
    const start = first ? monthKey(first) : currentMonth();
    const range = monthRange(start, currentMonth());
    return range.length < 6 ? lastMonths(6) : range.slice(-24);
  }, [first]);
  const series = useMemo(() => monthlySeries(transactions, accounts, months).map((p) => ({ ...p, deposits: 0, withdrawals: 0 })), [transactions, accounts, months]);
  const flows = useMemo(
    () =>
      months.map((m) => ({
        month: m,
        deposits: movements.filter((t) => t.kind === 'reserve_deposit' && monthKey(t.date) === m).reduce((a, t) => a + t.amount_cents, 0),
        withdrawals: movements.filter((t) => t.kind === 'reserve_withdrawal' && monthKey(t.date) === m).reduce((a, t) => a + t.amount_cents, 0),
      })),
    [movements, months],
  );

  const goal = household?.reserve_goal_cents ?? 0;
  const progress = goal > 0 ? (reserve.balance / goal) * 100 : 0;
  const missing = Math.max(goal - reserve.balance, 0);
  const goalDate = household?.reserve_goal_date;
  const monthsLeft = goalDate ? Math.max(Math.ceil(daysBetween(todayISO(), goalDate) / 30.44), 0) : null;

  return (
    <>
      <PageHeader
        title="Caixinha da Família"
        description="Reserva única da família — controlada separadamente do saldo das contas. Atualizada manualmente, sem movimentar o banco."
        actions={
          <>
            <Button variant="secondary" icon={<ArrowDownLeft className="size-4" />} onClick={() => openEntry({ kind: 'reserve_withdrawal' })} disabled={reserve.balance <= 0}>Retirar</Button>
            <Button icon={<ArrowUpRight className="size-4" />} onClick={() => openEntry({ kind: 'reserve_deposit' })}>Guardar</Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Card className="relative overflow-hidden p-6">
          <div className="absolute -right-10 -top-10 size-44 rounded-full bg-brand-soft" aria-hidden />
          <div className="relative">
            <p className="flex items-center gap-2 text-[13px] text-muted"><PiggyBank className="size-4 text-brand" /> Saldo guardado</p>
            <p className="num mt-2 text-[40px] font-semibold leading-none tracking-tight text-brand">{formatMoney(reserve.balance)}</p>
            <div className="mt-6 grid grid-cols-2 gap-4 border-t border-line pt-4 text-sm">
              <div>
                <p className="text-xs text-muted">Total depositado</p>
                <p className="num font-medium">{formatMoney(reserve.deposited)}</p>
              </div>
              <div>
                <p className="text-xs text-muted">Total retirado</p>
                <p className="num font-medium">{formatMoney(reserve.withdrawn)}</p>
              </div>
            </div>
          </div>
        </Card>

        <Card className="flex flex-col p-6">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-2 text-[13px] text-muted"><Target className="size-4" /> Meta</p>
            <button onClick={() => setGoalOpen(true)} className="text-xs font-medium text-brand hover:underline">{goal ? 'Alterar' : 'Definir meta'}</button>
          </div>
          {goal > 0 ? (
            <>
              <p className="num mt-2 text-2xl font-semibold">{formatMoney(goal)}</p>
              <Progress value={progress} className="mt-4 h-2.5" tone={progress >= 100 ? 'pos' : 'brand'} />
              <div className="mt-2 flex justify-between text-xs text-muted">
                <span className="num">{formatPct(progress, 1)} alcançado</span>
                <span>{missing > 0 ? `faltam ${formatMoney(missing)}` : 'Meta atingida 🎉'}</span>
              </div>
              {goalDate && missing > 0 && (
                <p className="mt-auto pt-4 text-xs text-ink-2">
                  Prazo {formatDate(goalDate)}
                  {monthsLeft ? ` · guardar cerca de ${formatMoney(Math.ceil(missing / monthsLeft))} por mês` : ' · prazo vencido'}
                </p>
              )}
            </>
          ) : (
            <p className="mt-3 text-sm text-muted">Defina quanto a família quer acumular na Caixinha (ex.: reserva de emergência de 6 meses de despesas).</p>
          )}
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Evolução da reserva" subtitle="Saldo da Caixinha ao fim de cada mês" />
          <div className="px-3 pb-4">
            <TrendLines area data={series} series={[{ key: 'reserve', name: 'Caixinha', color: SERIES.reserve }]} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Depósitos e retiradas por mês" />
          <div className="px-3 pb-4">
            <MonthlyBars data={flows} series={[{ key: 'deposits', name: 'Depósitos', color: SERIES.reserve }, { key: 'withdrawals', name: 'Retiradas', color: SERIES.expense }]} />
          </div>
        </Card>
      </div>

      <Card className="mt-4 overflow-hidden">
        <CardHeader title="Histórico de movimentações" subtitle="Clique em uma movimentação para editar ou corrigir" />
        <TransactionList
          items={movements}
          perspective="reserve"
          emptyState={<EmptyState icon={<PiggyBank className="size-5" />} title="Nenhuma movimentação ainda" description="Registre o primeiro depósito: o valor sai da conta escolhida e passa a contar na Caixinha." action={<Button onClick={() => openEntry({ kind: 'reserve_deposit' })}>Guardar dinheiro</Button>} />}
        />
      </Card>

      {goalOpen && <GoalModal onClose={() => setGoalOpen(false)} />}
    </>
  );
}

function GoalModal({ onClose }: { onClose: () => void }) {
  const { household, updateHousehold } = useFinance();
  const [value, setValue] = useState(household?.reserve_goal_cents ? centsToInput(household.reserve_goal_cents) : '');
  const [date, setDate] = useState(household?.reserve_goal_date ?? '');
  const [errors, setErrors] = useState<string[]>([]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const cents = value.trim() ? parseMoney(value) : 0;
    if (cents == null || cents < 0) return setErrors(['Informe um valor válido.']);
    if (date && date < todayISO()) return setErrors(['O prazo precisa ser uma data futura.']);
    const r = await updateHousehold({ reserve_goal_cents: cents, reserve_goal_date: date || null });
    if (!r.ok) return setErrors(r.errors);
    toast.success(cents ? 'Meta da Caixinha salva.' : 'Meta removida.');
    onClose();
  }
  return (
    <Modal open onClose={onClose} size="sm" title="Meta da Caixinha" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="goal-form">Salvar</Button></>}>
      <form id="goal-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Valor da meta" hint="Deixe vazio para remover a meta.">
          <MoneyInput value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
        <Field label="Prazo (opcional)">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <ErrorList errors={errors} />
      </form>
    </Modal>
  );
}
