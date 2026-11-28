import { Check, Pencil, X } from 'lucide-react';
import { useState } from 'react';
import { useFinance } from '@/store/finance';
import { usePlan } from '@/hooks/useFinanceView';
import { currentMonth, formatDateShort, type MonthKey } from '@/domain/dates';
import { centsToInput, formatMoney, parseMoney } from '@/domain/money';
import type { BudgetLine } from '@/domain/planning';
import { Badge, Card, CardHeader, MoneyInput, PageHeader, Progress, cn } from '@/components/ui';
import { CategoryIcon, Money } from '@/components/ui/finance';
import { toast } from '@/components/ui/feedback';
import { MonthPicker } from '@/components/ui/MonthPicker';
import { AlertsPanel } from '@/components/AlertsPanel';
import { openEntry } from '@/components/forms/EntryModal';
import { SERIES } from '@/components/charts';

export default function Planning() {
  const [month, setMonth] = useState<MonthKey>(currentMonth());
  const { plan, lines, alerts } = usePlan(month);
  const updateHousehold = useFinance((s) => s.updateHousehold);
  const totalBudget = lines.reduce((a, l) => a + (l.limit ?? 0), 0);

  // Barra de destinação da receita: despesas | guardado | falta para meta | livre
  const base = Math.max(plan.income, plan.expense + Math.max(plan.saved, 0), 1);
  const segs = [
    { key: 'exp', label: 'Despesas', value: plan.expense, color: SERIES.expense },
    { key: 'saved', label: 'Já guardado', value: Math.max(plan.saved, 0), color: SERIES.reserve },
    { key: 'goal', label: 'Falta p/ meta', value: Math.min(plan.missingForGoal, Math.max(plan.available - Math.max(plan.saved, 0), 0)), color: '#b3aaf0' },
    { key: 'free', label: 'Livre para gastar', value: Math.max(plan.canStillSpend, 0), color: '#d6d3cc' },
  ].filter((s) => s.value > 0);

  return (
    <>
      <PageHeader title="Planejamento" description="Quanto entra, quanto sai, quanto guardar e quanto ainda dá para gastar." actions={<MonthPicker value={month} onChange={setMonth} />} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-5 sm:p-6">
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
            <Metric label="A família recebe" value={plan.income} sub={plan.incomeForecast ? `${formatMoney(plan.incomeForecast)} previsto` : 'tudo lançado'} />
            <Metric label="A família gasta" value={plan.expense} sub={plan.expenseForecast ? `${formatMoney(plan.expenseForecast)} previsto` : 'tudo lançado'} />
            <Metric label="Sobra (antes de guardar)" value={plan.available} signed />
            <Metric label="Já guardado no mês" value={plan.saved} />
            <Metric label="Ainda pode guardar" value={plan.canStillSave} />
            <Metric label="Ainda pode gastar" value={plan.canStillSpend} signed highlight sub={plan.savingsGoal ? 'respeitando a meta de economia' : 'sem meta de economia'} />
          </div>

          <div className="mt-6">
            <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-subtle">
              {segs.map((s) => (
                <div key={s.key} title={`${s.label}: ${formatMoney(s.value)}`} className="h-full transition-[width] duration-500 first:rounded-l-full last:rounded-r-full" style={{ width: `${(s.value / base) * 100}%`, background: s.color }} />
              ))}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
              {segs.map((s) => (
                <span key={s.key} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: s.color }} />{s.label} <span className="num text-muted">{formatMoney(s.value)}</span></span>
              ))}
            </div>
            {plan.expense > plan.income && <p className="mt-3 text-xs text-neg">As despesas superam as receitas em {formatMoney(plan.expense - plan.income)}.</p>}
          </div>
        </Card>

        <div className="space-y-4">
          <SavingsGoalCard goal={plan.savingsGoal} saved={plan.saved} onSave={async (v) => {
            const r = await updateHousehold({ monthly_savings_goal_cents: v });
            r.ok ? toast.success('Meta mensal atualizada.') : toast.error(r.errors[0]);
          }} />
          <Card>
            <CardHeader title="Alertas do mês" />
            <AlertsPanel alerts={alerts} emptyText="Nenhum alerta para este mês." />
          </Card>
        </div>
      </div>

      <Card className="mt-4 overflow-hidden">
        <CardHeader
          title="Orçamento por categoria"
          subtitle={totalBudget ? `Limites somam ${formatMoney(totalBudget)} por mês · clique no limite para editar` : 'Defina limites mensais por categoria — você decide quanto. Clique em “Definir”.'}
        />
        <div className="hidden grid-cols-[1.5fr_1fr_1fr_1.4fr] gap-4 border-b border-line px-5 pb-2 text-[11px] font-medium uppercase tracking-wide text-muted md:grid">
          <span>Categoria</span><span className="text-right">Gasto + previsto</span><span className="text-right">Limite mensal</span><span>Uso</span>
        </div>
        <ul className="divide-y divide-line/70">
          {lines.map((l) => <BudgetRow key={l.category.id} line={l} />)}
        </ul>
      </Card>

      {plan.forecasts.length > 0 && (
        <Card className="mt-4 overflow-hidden">
          <CardHeader title="Previstos no mês" subtitle="Recorrências ainda não lançadas, já consideradas nos cálculos acima" />
          <ul className="divide-y divide-line/70">
            {plan.forecasts.map((f) => (
              <li key={f.key} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                <span className="min-w-0 truncate">{f.template.description} <span className="text-xs text-muted">· {formatDateShort(f.date)}</span></span>
                <span className="flex items-center gap-3">
                  <Money cents={f.template.kind === 'income' ? f.template.amount_cents : -f.template.amount_cents} signed />
                  <button onClick={() => openEntry({ kind: f.template.kind, occurrence: f })} className="text-xs font-medium text-brand hover:underline">Lançar</button>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function Metric({ label, value, sub, signed, highlight }: { label: string; value: number; sub?: string; signed?: boolean; highlight?: boolean }) {
  return (
    <div className={cn(highlight && 'rounded-xl bg-brand-soft p-3 -m-3')}>
      <p className={cn('text-xs', highlight ? 'text-brand' : 'text-muted')}>{label}</p>
      <Money cents={value} tone={signed ? (value < 0 ? 'neg' : 'none') : 'none'} className={cn('mt-0.5 block text-lg font-semibold sm:text-xl', highlight && value >= 0 && 'text-brand')} />
      {sub && <p className="text-[11px] text-muted">{sub}</p>}
    </div>
  );
}

function SavingsGoalCard({ goal, saved, onSave }: { goal: number; saved: number; onSave: (v: number) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(goal ? centsToInput(goal) : '');
  const pct = goal ? (saved / goal) * 100 : 0;
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <p className="text-[13px] text-muted">Meta mensal de economia</p>
        {!editing && <button onClick={() => { setValue(goal ? centsToInput(goal) : ''); setEditing(true); }} className="text-xs font-medium text-brand hover:underline">{goal ? 'Alterar' : 'Definir'}</button>}
      </div>
      {editing ? (
        <form
          className="mt-2 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const v = value.trim() ? parseMoney(value) : 0;
            if (v == null || v < 0) return toast.error('Valor inválido.');
            await onSave(v);
            setEditing(false);
          }}
        >
          <MoneyInput value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
          <button type="submit" aria-label="Salvar" className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand text-white"><Check className="size-4" /></button>
          <button type="button" aria-label="Cancelar" onClick={() => setEditing(false)} className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line"><X className="size-4" /></button>
        </form>
      ) : goal ? (
        <>
          <p className="num mt-1 text-xl font-semibold">{formatMoney(saved)} <span className="text-sm font-normal text-muted">de {formatMoney(goal)}</span></p>
          <Progress value={pct} className="mt-3" tone={pct >= 100 ? 'pos' : 'brand'} />
          <p className="mt-1.5 text-xs text-muted">{pct >= 100 ? 'Meta do mês alcançada.' : `Faltam ${formatMoney(goal - saved)} — guarde pela Caixinha.`}</p>
        </>
      ) : (
        <p className="mt-1 text-sm text-muted">Sem meta definida.</p>
      )}
    </Card>
  );
}

function BudgetRow({ line }: { line: BudgetLine }) {
  const saveBudget = useFinance((s) => s.saveBudget);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const tone = line.status === 'over' ? 'neg' : line.status === 'warning' ? 'warn' : 'pos';

  async function save() {
    const v = value.trim() === '' ? null : parseMoney(value);
    if (value.trim() !== '' && (v == null || v < 0)) return toast.error('Limite inválido.');
    const r = await saveBudget(line.category.id, v);
    if (!r.ok) return toast.error(r.errors[0]);
    setEditing(false);
  }

  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-5 py-3 md:grid-cols-[1.5fr_1fr_1fr_1.4fr]">
      <div className="flex min-w-0 items-center gap-3">
        <CategoryIcon category={line.category} size="sm" />
        <span className="truncate text-sm">{line.category.name}</span>
        {line.status === 'over' && <Badge tone="neg">Acima</Badge>}
        {line.status === 'warning' && <Badge tone="warn">Perto</Badge>}
      </div>
      <div className="text-right text-sm">
        <Money cents={line.projected} className="font-medium" />
        {line.forecast > 0 && <p className="text-[11px] text-muted">{formatMoney(line.forecast)} previsto</p>}
      </div>
      <div className="col-span-2 flex items-center justify-between gap-2 md:col-span-1 md:justify-end">
        <span className="text-xs text-muted md:hidden">Limite</span>
        {editing ? (
          <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <MoneyInput value={value} onChange={(e) => setValue(e.target.value)} className="h-8 w-32" autoFocus placeholder="sem limite" />
            <button type="submit" aria-label="Salvar limite" className="flex size-8 items-center justify-center rounded-lg bg-brand text-white"><Check className="size-3.5" /></button>
            <button type="button" aria-label="Cancelar" onClick={() => setEditing(false)} className="flex size-8 items-center justify-center rounded-lg border border-line"><X className="size-3.5" /></button>
          </form>
        ) : (
          <button onClick={() => { setValue(line.limit != null ? centsToInput(line.limit) : ''); setEditing(true); }} className="group flex items-center gap-1.5 rounded-md px-2 py-1 text-sm hover:bg-subtle">
            {line.limit != null ? <span className="num">{formatMoney(line.limit)}</span> : <span className="text-brand">Definir</span>}
            <Pencil className="size-3 text-faint group-hover:text-muted" />
          </button>
        )}
      </div>
      <div className="col-span-2 md:col-span-1">
        {line.limit ? (
          <div className="flex items-center gap-2">
            <Progress value={line.usage} tone={tone} className="h-1.5" />
            <span className="num w-10 text-right text-xs text-muted">{Math.round(line.usage)}%</span>
          </div>
        ) : (
          <span className="text-xs text-faint">—</span>
        )}
      </div>
    </li>
  );
}
