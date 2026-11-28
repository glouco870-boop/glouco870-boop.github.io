import { useMemo } from 'react';
import { useFinance } from '@/store/finance';
import { accountBalances, reserveTotals, totalAvailable } from '@/domain/balances';
import { budgetLines, buildAlerts, monthPlan, upcomingBills } from '@/domain/planning';
import { formatMoney } from '@/domain/money';
import { currentMonth, type MonthKey } from '@/domain/dates';

/** Indicadores derivados do livro-caixa — sempre recalculados a partir dos lançamentos. */
export function useBalances() {
  const accounts = useFinance((s) => s.accounts);
  const transactions = useFinance((s) => s.transactions);
  return useMemo(() => {
    const byAccount = accountBalances(accounts, transactions);
    return { byAccount, available: totalAvailable(accounts, transactions), reserve: reserveTotals(transactions) };
  }, [accounts, transactions]);
}

export function usePlan(month: MonthKey = currentMonth()) {
  const transactions = useFinance((s) => s.transactions);
  const categories = useFinance((s) => s.categories);
  const budgets = useFinance((s) => s.budgets);
  const goal = useFinance((s) => s.household?.monthly_savings_goal_cents ?? 0);
  return useMemo(() => {
    const plan = monthPlan(transactions, month, goal);
    const lines = budgetLines(transactions, categories, budgets, month, plan.forecasts);
    const bills = upcomingBills(transactions, 7);
    const alerts = buildAlerts({ plan, budgets: lines, bills: month === currentMonth() ? bills : [], formatMoney });
    return { plan, lines, bills, alerts };
  }, [transactions, categories, budgets, goal, month]);
}
