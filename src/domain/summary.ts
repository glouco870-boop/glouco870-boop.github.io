import { inRange, monthEnd, monthStart, shiftMonth, type MonthKey } from './dates';
import { reserveBalance, totalAvailable } from './balances';
import type { Account, Category, Cents, ISODate, Transaction } from './types';

export interface PeriodTotals {
  income: Cents;
  expense: Cents;
  expensePaid: Cents;
  expensePending: Cents;
  incomePaid: Cents;
  incomePending: Cents;
  /** Receitas − despesas (inclui pendentes: é a previsão do mês) */
  net: Cents;
  /** Recebido − pago: o saldo de verdade do mês, sem pendentes */
  netPaid: Cents;
  reserveDeposits: Cents;
  reserveWithdrawals: Cents;
  /** Depósitos − retiradas na Caixinha */
  reserveNet: Cents;
  /** % da receita que sobrou */
  savingsRate: number;
}

export function periodTotals(txs: Transaction[], from: ISODate, to: ISODate): PeriodTotals {
  const t: PeriodTotals = {
    income: 0,
    expense: 0,
    expensePaid: 0,
    expensePending: 0,
    incomePaid: 0,
    incomePending: 0,
    net: 0,
    netPaid: 0,
    reserveDeposits: 0,
    reserveWithdrawals: 0,
    reserveNet: 0,
    savingsRate: 0,
  };
  for (const tx of txs) {
    if (!inRange(tx.date, from, to)) continue;
    switch (tx.kind) {
      case 'income':
        t.income += tx.amount_cents;
        if (tx.status === 'paid') t.incomePaid += tx.amount_cents;
        else t.incomePending += tx.amount_cents;
        break;
      case 'expense':
        t.expense += tx.amount_cents;
        if (tx.status === 'paid') t.expensePaid += tx.amount_cents;
        else t.expensePending += tx.amount_cents;
        break;
      case 'reserve_deposit':
        t.reserveDeposits += tx.amount_cents;
        break;
      case 'reserve_withdrawal':
        t.reserveWithdrawals += tx.amount_cents;
        break;
      // transferências entre contas próprias não entram em totais
    }
  }
  t.net = t.income - t.expense;
  t.netPaid = t.incomePaid - t.expensePaid;
  t.reserveNet = t.reserveDeposits - t.reserveWithdrawals;
  t.savingsRate = t.income > 0 ? (t.net / t.income) * 100 : 0;
  return t;
}

export const monthTotals = (txs: Transaction[], m: MonthKey) => periodTotals(txs, monthStart(m), monthEnd(m));

/** Variação percentual entre dois valores (null quando não há base de comparação). */
export function variation(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

export interface CategorySlice {
  categoryId: string | null;
  name: string;
  color: string;
  total: Cents;
  share: number;
}

export function expensesByCategory(txs: Transaction[], categories: Category[], from: ISODate, to: ISODate, kind: 'expense' | 'income' = 'expense'): CategorySlice[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const totals = new Map<string | null, Cents>();
  let all = 0;
  for (const tx of txs) {
    if (tx.kind !== kind || !inRange(tx.date, from, to)) continue;
    const key = tx.category_id && byId.has(tx.category_id) ? tx.category_id : null;
    totals.set(key, (totals.get(key) ?? 0) + tx.amount_cents);
    all += tx.amount_cents;
  }
  return [...totals.entries()]
    .map(([id, total]) => {
      const c = id ? byId.get(id) : undefined;
      return { categoryId: id, name: c?.name ?? 'Sem categoria', color: c?.color ?? '#a8a29e', total, share: all ? (total / all) * 100 : 0 };
    })
    .sort((a, b) => b.total - a.total);
}

export interface MonthPoint {
  month: MonthKey;
  income: Cents;
  expense: Cents;
  net: Cents;
  netPaid: Cents;
  reserveNet: Cents;
  /** Saldo das contas no fim do mês */
  available: Cents;
  /** Saldo da Caixinha no fim do mês */
  reserve: Cents;
  /** Contas + Caixinha */
  netWorth: Cents;
}

export function monthlySeries(txs: Transaction[], accounts: Account[], months: MonthKey[]): MonthPoint[] {
  return months.map((m) => {
    const t = monthTotals(txs, m);
    const end = monthEnd(m);
    const available = totalAvailable(accounts, txs, end);
    const reserve = reserveBalance(txs, end);
    return { month: m, income: t.income, expense: t.expense, net: t.net, netPaid: t.netPaid, reserveNet: t.reserveNet, available, reserve, netWorth: available + reserve };
  });
}

export const previousMonth = (m: MonthKey) => shiftMonth(m, -1);
