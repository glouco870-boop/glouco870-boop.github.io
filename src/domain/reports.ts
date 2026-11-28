import { inRange, monthKey, monthRange, type MonthKey } from './dates';
import { expensesByCategory, monthlySeries, periodTotals, type MonthPoint } from './summary';
import type { Account, Category, ISODate, Transaction, TxKind } from './types';

export interface ReportFilter {
  from: ISODate;
  to: ISODate;
  categoryId: string | 'all';
  kind: TxKind | 'all';
}

export function filterTransactions(txs: Transaction[], f: ReportFilter): Transaction[] {
  return txs
    .filter((t) => inRange(t.date, f.from, f.to))
    .filter((t) => f.kind === 'all' || t.kind === f.kind)
    .filter((t) => f.categoryId === 'all' || t.category_id === f.categoryId)
    .sort((a, b) => (a.date === b.date ? b.created_at.localeCompare(a.created_at) : a.date < b.date ? 1 : -1));
}

export interface Report {
  filter: ReportFilter;
  rows: Transaction[];
  totals: ReturnType<typeof periodTotals>;
  byCategory: ReturnType<typeof expensesByCategory>;
  incomeByCategory: ReturnType<typeof expensesByCategory>;
  series: MonthPoint[];
}

export function buildReport(txs: Transaction[], accounts: Account[], categories: Category[], f: ReportFilter): Report {
  const rows = filterTransactions(txs, f);
  // Totais respeitam categoria/tipo filtrados; a série mensal também.
  const scoped = txs.filter((t) => (f.kind === 'all' || t.kind === f.kind) && (f.categoryId === 'all' || t.category_id === f.categoryId));
  const months: MonthKey[] = monthRange(monthKey(f.from), monthKey(f.to));
  const seriesBase = monthlySeries(txs, accounts, months);
  const scopedSeries = monthlySeries(scoped, [], months);
  const series = seriesBase.map((p, i) => ({ ...p, income: scopedSeries[i].income, expense: scopedSeries[i].expense, net: scopedSeries[i].net }));
  return {
    filter: f,
    rows,
    totals: periodTotals(scoped, f.from, f.to),
    byCategory: expensesByCategory(scoped, categories, f.from, f.to, 'expense'),
    incomeByCategory: expensesByCategory(scoped, categories, f.from, f.to, 'income'),
    series,
  };
}
