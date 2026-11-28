import { addDaysISO, daysBetween, monthEnd, monthStart, todayISO, type MonthKey } from './dates';
import { pendingOccurrences, type VirtualOccurrence } from './recurrence';
import { periodTotals } from './summary';
import type { Budget, Category, Cents, ISODate, Transaction } from './types';

export interface MonthPlan {
  month: MonthKey;
  /** Receitas lançadas + recorrentes previstas */
  income: Cents;
  incomeRealized: Cents;
  incomeForecast: Cents;
  /** Despesas lançadas + recorrentes previstas */
  expense: Cents;
  expenseRealized: Cents;
  expenseForecast: Cents;
  /** Receitas − despesas, antes de outras destinações */
  available: Cents;
  savingsGoal: Cents;
  /** Depósitos − retiradas na Caixinha no mês */
  saved: Cents;
  /** Quanto ainda pode ir para a Caixinha (sobra − já guardado) */
  canStillSave: Cents;
  /** Quanto falta para a meta do mês */
  missingForGoal: Cents;
  /** Quanto ainda pode gastar respeitando a meta */
  canStillSpend: Cents;
  forecasts: VirtualOccurrence[];
}

export function monthPlan(txs: Transaction[], m: MonthKey, savingsGoal: Cents): MonthPlan {
  const from = monthStart(m);
  const to = monthEnd(m);
  const t = periodTotals(txs, from, to);
  const forecasts = pendingOccurrences(txs, from, to);
  const incomeForecast = forecasts.filter((f) => f.template.kind === 'income').reduce((a, f) => a + f.template.amount_cents, 0);
  const expenseForecast = forecasts.filter((f) => f.template.kind === 'expense').reduce((a, f) => a + f.template.amount_cents, 0);
  const income = t.income + incomeForecast;
  const expense = t.expense + expenseForecast;
  const available = income - expense;
  const saved = t.reserveNet;
  const missingForGoal = Math.max(savingsGoal - saved, 0);
  return {
    month: m,
    income,
    incomeRealized: t.income,
    incomeForecast,
    expense,
    expenseRealized: t.expense,
    expenseForecast,
    available,
    savingsGoal,
    saved,
    canStillSave: Math.max(available - saved, 0),
    missingForGoal,
    canStillSpend: available - saved - missingForGoal,
    forecasts,
  };
}

export interface BudgetLine {
  category: Category;
  limit: Cents | null;
  spent: Cents;
  forecast: Cents;
  /** gasto + previsto */
  projected: Cents;
  usage: number;
  status: 'ok' | 'warning' | 'over' | 'none';
}

export function budgetLines(txs: Transaction[], categories: Category[], budgets: Budget[], m: MonthKey, forecasts: VirtualOccurrence[]): BudgetLine[] {
  const from = monthStart(m);
  const to = monthEnd(m);
  const limits = new Map(budgets.map((b) => [b.category_id, b.limit_cents]));
  return categories
    .filter((c) => c.kind === 'expense')
    .map((c) => {
      const spent = txs.filter((t) => t.kind === 'expense' && t.category_id === c.id && t.date >= from && t.date <= to).reduce((a, t) => a + t.amount_cents, 0);
      const forecast = forecasts.filter((f) => f.template.kind === 'expense' && f.template.category_id === c.id).reduce((a, f) => a + f.template.amount_cents, 0);
      const limit = limits.has(c.id) ? limits.get(c.id)! : null;
      const projected = spent + forecast;
      const usage = limit ? (projected / limit) * 100 : 0;
      const status: BudgetLine['status'] = limit == null || limit === 0 ? 'none' : projected > limit ? 'over' : usage >= 85 ? 'warning' : 'ok';
      return { category: c, limit, spent, forecast, projected, usage, status };
    })
    .sort((a, b) => b.projected - a.projected);
}

// ───────────────────────────── Vencimentos e alertas ─────────────────────────────

export interface DueItem {
  key: string;
  description: string;
  amount: Cents;
  date: ISODate;
  categoryId: string | null;
  /** lançamento pendente já existente */
  tx?: Transaction;
  /** ocorrência recorrente ainda não lançada */
  occurrence?: VirtualOccurrence;
  daysUntil: number;
}

/** Despesas pendentes e recorrentes previstas até `horizonDays` dias à frente (inclui atrasadas). */
export function upcomingBills(txs: Transaction[], horizonDays = 7, today: ISODate = todayISO()): DueItem[] {
  const limit = addDaysISO(today, horizonDays);
  const items: DueItem[] = [];
  for (const t of txs) {
    if (t.kind === 'expense' && t.status === 'pending' && t.date <= limit) {
      items.push({ key: t.id, description: t.description, amount: t.amount_cents, date: t.date, categoryId: t.category_id, tx: t, daysUntil: daysBetween(today, t.date) });
    }
  }
  // Ocorrências previstas a partir de 60 dias atrás (atrasadas) até o limite
  for (const o of pendingOccurrences(txs, addDaysISO(today, -60), limit)) {
    if (o.template.kind !== 'expense') continue;
    items.push({ key: o.key, description: o.template.description, amount: o.template.amount_cents, date: o.date, categoryId: o.template.category_id, occurrence: o, daysUntil: daysBetween(today, o.date) });
  }
  return items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export type AlertLevel = 'danger' | 'warning' | 'info';
export interface FinanceAlert {
  id: string;
  level: AlertLevel;
  title: string;
  detail: string;
  link?: string;
}

export function buildAlerts(params: {
  plan: MonthPlan;
  budgets: BudgetLine[];
  bills: DueItem[];
  today?: ISODate;
  formatMoney: (c: Cents) => string;
}): FinanceAlert[] {
  const { plan, budgets, bills, formatMoney } = params;
  const today = params.today ?? todayISO();
  const alerts: FinanceAlert[] = [];

  for (const b of budgets) {
    if (b.status === 'over') {
      alerts.push({ id: `budget-over-${b.category.id}`, level: 'danger', title: `${b.category.name} acima do orçamento`, detail: `${formatMoney(b.projected)} de ${formatMoney(b.limit!)} (${Math.round(b.usage)}%)`, link: '/planejamento' });
    } else if (b.status === 'warning') {
      alerts.push({ id: `budget-warn-${b.category.id}`, level: 'warning', title: `${b.category.name} perto do limite`, detail: `${Math.round(b.usage)}% do orçamento usado`, link: '/planejamento' });
    }
  }

  if (plan.income > 0 && plan.expense >= plan.income) {
    alerts.push({ id: 'expense-over-income', level: 'danger', title: 'Despesas superam as receitas', detail: `Despesas de ${formatMoney(plan.expense)} contra receitas de ${formatMoney(plan.income)} no mês`, link: '/planejamento' });
  } else if (plan.income > 0 && plan.expense >= plan.income * 0.9) {
    alerts.push({ id: 'expense-near-income', level: 'warning', title: 'Despesas próximas das receitas', detail: `${Math.round((plan.expense / plan.income) * 100)}% da receita do mês já está comprometida`, link: '/planejamento' });
  } else if (plan.income === 0 && plan.expense > 0) {
    alerts.push({ id: 'no-income', level: 'warning', title: 'Nenhuma receita no mês', detail: `Há ${formatMoney(plan.expense)} em despesas e nenhuma receita lançada`, link: '/receitas' });
  }

  const overdue = bills.filter((b) => b.daysUntil < 0);
  const soon = bills.filter((b) => b.daysUntil >= 0);
  if (overdue.length) {
    alerts.push({ id: 'bills-overdue', level: 'danger', title: overdue.length === 1 ? '1 conta atrasada' : `${overdue.length} contas atrasadas`, detail: overdue.slice(0, 3).map((b) => b.description).join(', '), link: '/despesas?aba=vencimentos' });
  }
  if (soon.length) {
    const total = soon.reduce((a, b) => a + b.amount, 0);
    alerts.push({ id: 'bills-soon', level: 'warning', title: soon.length === 1 ? '1 conta vence em breve' : `${soon.length} contas vencem em breve`, detail: `${formatMoney(total)} nos próximos dias`, link: '/despesas?aba=vencimentos' });
  }

  if (plan.savingsGoal > 0 && plan.saved < plan.savingsGoal) {
    const start = monthStart(plan.month);
    const end = monthEnd(plan.month);
    const isCurrent = today >= start && today <= end;
    const isPast = today > end;
    const elapsed = isCurrent ? (daysBetween(start, today) + 1) / (daysBetween(start, end) + 1) : isPast ? 1 : 0;
    if (isPast || elapsed >= 0.5 || plan.canStillSpend < 0) {
      alerts.push({
        id: 'savings-goal',
        level: plan.available < plan.savingsGoal ? 'danger' : 'warning',
        title: 'Meta de economia não alcançada',
        detail:
          plan.available < plan.savingsGoal
            ? `A sobra prevista (${formatMoney(Math.max(plan.available, 0))}) não cobre a meta de ${formatMoney(plan.savingsGoal)}`
            : `Faltam ${formatMoney(plan.missingForGoal)} para a meta de ${formatMoney(plan.savingsGoal)}`,
        link: '/caixinha',
      });
    }
  }
  return alerts;
}
