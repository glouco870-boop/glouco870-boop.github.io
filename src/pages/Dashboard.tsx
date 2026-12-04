import { ArrowRight, PiggyBank, Plus, Receipt, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useFinance } from '@/store/finance';
import { useBalances, usePlan } from '@/hooks/useFinanceView';
import { currentMonth, lastMonths, monthEnd, monthStart, type MonthKey } from '@/domain/dates';
import { expensesByCategory, monthTotals, monthlySeries, previousMonth, variation } from '@/domain/summary';
import { formatMoney, formatPct } from '@/domain/money';
import { Button, Card, CardHeader, EmptyState, Progress, cn } from '@/components/ui';
import { Delta, Money } from '@/components/ui/finance';
import { toast } from '@/components/ui/feedback';
import { MonthPicker } from '@/components/ui/MonthPicker';
import { CategoryBreakdown, MonthlyBars, SERIES, TrendLines } from '@/components/charts';
import { AlertsPanel } from '@/components/AlertsPanel';
import { TransactionList } from '@/components/TransactionList';
import { openEntry } from '@/components/forms/EntryModal';

export default function Dashboard() {
  const [month, setMonth] = useState<MonthKey>(currentMonth());
  const { accounts, transactions, categories, household } = useFinance();
  const { reserve } = useBalances();
  const { plan, alerts } = usePlan(month);
  const navigate = useNavigate();

  const t = useMemo(() => monthTotals(transactions, month), [transactions, month]);
  const prev = useMemo(() => monthTotals(transactions, previousMonth(month)), [transactions, month]);
  const series = useMemo(() => monthlySeries(transactions, accounts, lastMonths(6, month)), [transactions, accounts, month]);
  const byCategory = useMemo(() => expensesByCategory(transactions, categories, monthStart(month), monthEnd(month)), [transactions, categories, month]);
  const recent = useMemo(() => transactions.filter((x) => x.date <= monthEnd(month)).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 6), [transactions, month]);

  if (accounts.length === 0 && transactions.length === 0) return <Welcome />;

  // O recado acompanha o saldo: só o que já foi recebido e pago.
  const spentShare = t.incomePaid > 0 ? (t.expensePaid / t.incomePaid) * 100 : null;
  const verdict =
    t.incomePaid === 0 && t.expensePaid === 0
      ? { tone: 'neutral', text: t.income || t.expense ? 'Ainda não há nada pago ou recebido neste mês — só lançamentos pendentes.' : 'Ainda não há receitas ou despesas lançadas neste mês.' }
      : t.incomePaid === 0
        ? { tone: 'neg', text: `Vocês pagaram ${formatMoney(t.expensePaid)} e ainda não receberam nada neste mês.` }
        : t.netPaid >= 0
          ? { tone: 'pos', text: `Vocês estão gastando menos do que recebem: ${formatPct(spentShare!, 0)} do que entrou já foi usado e sobraram ${formatMoney(t.netPaid)}.` }
          : { tone: 'neg', text: `Atenção: o que foi pago passou o que entrou em ${formatMoney(-t.netPaid)} neste mês.` };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-muted">{household?.name}</p>
          <h1 className="text-[22px] font-semibold tracking-tight sm:text-2xl">Visão geral</h1>
        </div>
        <MonthPicker value={month} onChange={setMonth} />
      </div>

      {/* ── Saldos ── */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[1.4fr_1fr]">
        <Card className="p-5 sm:p-6">
          {/* Saldo = o que já entrou − o que já foi pago no mês escolhido. Pendentes ficam de fora; a Caixinha também. */}
          <div className="flex items-center gap-2 text-[13px] text-muted"><Wallet className="size-4" /> Saldo do mês</div>
          <p className="num mt-2 text-[34px] font-semibold leading-none tracking-tight sm:text-[40px]">
            <Money cents={t.netPaid} tone={t.netPaid < 0 ? 'neg' : 'none'} />
          </p>
          <p className="mt-2 text-xs text-muted">{formatMoney(t.incomePaid)} recebido − {formatMoney(t.expensePaid)} pago · a Caixinha não entra</p>
          {(t.expensePending > 0 || t.incomePending > 0) && (
            <p className="mt-1 text-xs text-muted">
              Ainda {[t.expensePending > 0 && `a pagar ${formatMoney(t.expensePending)}`, t.incomePending > 0 && `a receber ${formatMoney(t.incomePending)}`].filter(Boolean).join(' · ')}
              {' '}→ previsto no fim do mês: <span className="num font-medium text-ink-2">{formatMoney(t.net)}</span>
            </p>
          )}
          <div className={cn('mt-5 flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-[13px]', verdict.tone === 'pos' ? 'bg-pos-soft text-pos' : verdict.tone === 'neg' ? 'bg-neg-soft text-neg' : 'bg-subtle text-ink-2')}>
            <span className="mt-1 size-2 shrink-0 rounded-full bg-current" />
            {verdict.text}
          </div>
        </Card>
        <Card className="flex flex-col p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[13px] text-muted"><PiggyBank className="size-4" /> Caixinha da Família</div>
            <Link to="/caixinha" className="text-xs font-medium text-brand hover:underline">Abrir</Link>
          </div>
          <p className="num mt-2 text-[28px] font-semibold leading-none tracking-tight text-brand">{formatMoney(reserve.balance)}</p>
          {household && household.reserve_goal_cents > 0 ? (
            <div className="mt-auto pt-5">
              <div className="mb-1.5 flex justify-between text-xs text-muted">
                <span>Meta {formatMoney(household.reserve_goal_cents)}</span>
                <span className="num">{formatPct((reserve.balance / household.reserve_goal_cents) * 100, 0)}</span>
              </div>
              <Progress value={(reserve.balance / household.reserve_goal_cents) * 100} />
            </div>
          ) : (
            <p className="mt-auto pt-5 text-xs text-muted">Defina uma meta na tela da Caixinha.</p>
          )}
        </Card>
      </div>

      {/* ── Indicadores do mês ── */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Receitas do mês" value={t.income} delta={variation(t.income, prev.income)} />
        <Kpi label="Despesas do mês" value={t.expense} delta={variation(t.expense, prev.expense)} inverse sub={t.expensePending ? `${formatMoney(t.expensePending)} pendente` : undefined} />
        <Kpi label="Sobra prevista" value={t.net} delta={variation(t.net, prev.net)} signed sub={t.income ? `${formatPct(t.savingsRate, 0)} da receita` : undefined} />
        <Kpi
          label="Guardado no mês"
          value={t.reserveNet}
          delta={variation(t.reserveNet, prev.reserveNet)}
          sub={plan.savingsGoal ? `Meta ${formatMoney(plan.savingsGoal)}` : 'Sem meta mensal'}
          progress={plan.savingsGoal ? (t.reserveNet / plan.savingsGoal) * 100 : undefined}
        />
      </div>

      {/* ── Gráficos ── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader title="Receitas × despesas" subtitle="Últimos 6 meses" />
          <div className="px-3 pb-4">
            <MonthlyBars data={series} series={[{ key: 'income', name: 'Receitas', color: SERIES.income }, { key: 'expense', name: 'Despesas', color: SERIES.expense }]} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Gastos por categoria" subtitle={`${formatMoney(t.expense)} no mês`} />
          <div className="px-5 pb-5">
            {byCategory.length ? (
              <CategoryBreakdown slices={byCategory} onSelect={(id) => id && navigate(`/despesas?categoria=${id}&mes=${month}`)} />
            ) : (
              <p className="py-10 text-center text-sm text-muted">Nenhuma despesa neste mês.</p>
            )}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Saldo de cada mês" subtitle="Recebido − pago em cada mês (sem pendentes e sem a Caixinha)" />
          <div className="px-3 pb-4">
            <TrendLines data={series} series={[{ key: 'netPaid', name: 'Saldo do mês', color: SERIES.net }]} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Evolução do dinheiro guardado" subtitle="Saldo da Caixinha ao fim de cada mês" />
          <div className="px-3 pb-4">
            <TrendLines area data={series} series={[{ key: 'reserve', name: 'Caixinha', color: SERIES.reserve }]} />
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.5fr]">
        <Card>
          <CardHeader title="Alertas" subtitle={alerts.length ? `${alerts.length} ponto(s) de atenção` : undefined} />
          <AlertsPanel alerts={alerts} />
        </Card>
        <Card className="overflow-clip">
          <CardHeader title="Últimos lançamentos" action={<Link to="/relatorios" className="flex items-center gap-1 text-xs font-medium text-brand hover:underline">Ver todos <ArrowRight className="size-3" /></Link>} />
          <TransactionList items={recent} limit={6} emptyState={<p className="px-5 pb-6 text-sm text-muted">Nenhum lançamento ainda.</p>} />
        </Card>
      </div>
    </div>
  );
}

function Kpi({ label, value, delta, inverse, signed, sub, progress }: { label: string; value: number; delta: number | null; inverse?: boolean; signed?: boolean; sub?: string; progress?: number }) {
  return (
    <Card className="p-4">
      <p className="text-[13px] text-muted">{label}</p>
      <p className="num mt-1.5 text-xl font-semibold tracking-tight">
        <Money cents={value} signed={signed} />
      </p>
      {progress !== undefined && <Progress value={progress} className="mt-2 h-1.5" tone={progress >= 100 ? 'pos' : 'brand'} />}
      <div className="mt-1.5 space-y-0.5">
        {sub && <p className="text-xs text-muted">{sub}</p>}
        <Delta value={delta} inverse={inverse} />
      </div>
    </Card>
  );
}

function Welcome() {
  const loadDemo = useFinance((s) => s.loadDemo);
  return (
    <Card className="mx-auto max-w-xl">
      <EmptyState
        icon={<Receipt className="size-5" />}
        title="Bem-vindos ao controle financeiro da família"
        description="Comece lançando as receitas e despesas da casa. Não precisa cadastrar conta de banco."
        action={
          <div className="flex flex-col items-center gap-3">
            <Button icon={<Plus className="size-4" />} onClick={() => openEntry({ kind: 'expense' })}>Fazer o primeiro lançamento</Button>
            <button
              className="text-[13px] text-muted underline-offset-2 hover:text-ink hover:underline"
              onClick={async () => {
                const r = await loadDemo();
                if (!r.ok) toast.error(r.errors[0]);
                else toast.info('Dados de demonstração carregados. Remova-os em Configurações quando quiser.');
              }}
            >
              Ou explorar com dados de demonstração (removíveis)
            </button>
          </div>
        }
      />
    </Card>
  );
}
