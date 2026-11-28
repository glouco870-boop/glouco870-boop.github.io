import { describe, expect, it } from 'vitest';
import { accountBalance, accountBalances, reserveBalance, reserveNegativeDate, totalAvailable } from './balances';
import { parseMoney, splitCents } from './money';
import { occurrencesBetween, pendingOccurrences } from './recurrence';
import { monthTotals, periodTotals } from './summary';
import { budgetLines, monthPlan, upcomingBills } from './planning';
import { simulateRetirement, realAnnualPct } from './retirement';
import { buildInstallments, validateTransaction } from './validation';
import { buildReport } from './reports';
import type { Account, Category, Transaction } from './types';

const acc = (id: string, initial = 0): Account => ({ id, household_id: 'h', name: id, type: 'checking', institution: null, initial_balance_cents: initial, color: '#000', archived: false, is_demo: false, created_at: '' });
let seq = 0;
const tx = (p: Partial<Transaction> & Pick<Transaction, 'kind' | 'amount_cents' | 'date'>): Transaction => ({
  id: `t${++seq}`, household_id: 'h', description: 'x', category_id: null, account_id: 'a', to_account_id: null, payment_method: null, expense_type: null,
  status: 'paid', recurrence: 'none', recurrence_end: null, recurrence_parent_id: null, occurrence_date: null, installment_group: null,
  installment_number: null, installment_total: null, notes: null, is_demo: false, created_by: null, created_at: `2026-01-01T00:00:${String(seq).padStart(2, '0')}`, updated_at: '', ...p,
});

describe('dinheiro', () => {
  it('interpreta valores no formato brasileiro', () => {
    expect(parseMoney('1.234,56')).toBe(123456);
    expect(parseMoney('R$ 10')).toBe(1000);
    expect(parseMoney('10,5')).toBe(1050);
    expect(parseMoney('1234.56')).toBe(123456);
    expect(parseMoney('1.000')).toBe(100000);
    expect(parseMoney('-50,00')).toBe(-5000);
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('')).toBeNull();
  });
  it('divide parcelas sem perder centavos', () => {
    const parts = splitCents(10000, 3);
    expect(parts).toEqual([3334, 3333, 3333]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(10000);
  });
});

describe('saldos', () => {
  const a = acc('a', 100000);
  const b = acc('b', 0);
  const txs = [
    tx({ kind: 'income', amount_cents: 800000, date: '2026-03-05' }),
    tx({ kind: 'expense', amount_cents: 500000, date: '2026-03-10' }),
    tx({ kind: 'expense', amount_cents: 20000, date: '2026-03-12', status: 'pending' }),
    tx({ kind: 'transfer', amount_cents: 50000, date: '2026-03-15', to_account_id: 'b' }),
    tx({ kind: 'reserve_deposit', amount_cents: 100000, date: '2026-03-20' }),
    tx({ kind: 'reserve_withdrawal', amount_cents: 30000, date: '2026-03-25', account_id: 'b' }),
  ];

  it('pendentes não movimentam saldo; transferências e caixinha movimentam contas', () => {
    expect(accountBalance(a, txs)).toBe(100000 + 800000 - 500000 - 50000 - 100000);
    expect(accountBalance(b, txs)).toBe(50000 + 30000);
    const map = accountBalances([a, b], txs);
    expect(map.get('a')).toBe(250000);
    expect(map.get('b')).toBe(80000);
  });

  it('Caixinha é contada separadamente e o total não duplica', () => {
    expect(reserveBalance(txs)).toBe(70000);
    // patrimônio = saldo inicial + receitas − despesas pagas (depósitos/transferências não somem nem criam dinheiro)
    expect(totalAvailable([a, b], txs) + reserveBalance(txs)).toBe(100000 + 800000 - 500000);
  });

  it('depósitos, retiradas e transferências não entram como receita/despesa', () => {
    const t = monthTotals(txs, '2026-03');
    expect(t.income).toBe(800000);
    expect(t.expense).toBe(520000);
    expect(t.expensePending).toBe(20000);
    expect(t.net).toBe(280000);
    expect(t.reserveNet).toBe(70000);
  });

  it('detecta Caixinha negativa na linha do tempo', () => {
    expect(reserveNegativeDate([tx({ kind: 'reserve_deposit', amount_cents: 100, date: '2026-01-02' }), tx({ kind: 'reserve_withdrawal', amount_cents: 200, date: '2026-01-01' })])).toBe('2026-01-01');
    expect(reserveNegativeDate([tx({ kind: 'reserve_deposit', amount_cents: 300, date: '2026-01-01' }), tx({ kind: 'reserve_withdrawal', amount_cents: 200, date: '2026-01-01' })])).toBeNull();
  });
});

describe('recorrências', () => {
  it('mensal no dia 31 não "deriva"', () => {
    const t = tx({ kind: 'expense', amount_cents: 100, date: '2026-01-31', recurrence: 'monthly' });
    expect(occurrencesBetween(t, '2026-01-01', '2026-04-30')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  });

  it('não duplica ocorrências já lançadas e respeita o fim', () => {
    const tpl = tx({ kind: 'expense', amount_cents: 100, date: '2026-01-10', recurrence: 'monthly', recurrence_end: '2026-04-15' });
    const launched = tx({ kind: 'expense', amount_cents: 100, date: '2026-02-11', recurrence_parent_id: tpl.id, occurrence_date: '2026-02-10' });
    const pend = pendingOccurrences([tpl, launched], '2026-01-01', '2026-12-31').map((o) => o.date);
    expect(pend).toEqual(['2026-03-10', '2026-04-10']);
  });

  it('semanal', () => {
    const t = tx({ kind: 'income', amount_cents: 100, date: '2026-03-02', recurrence: 'weekly' });
    expect(occurrencesBetween(t, '2026-03-01', '2026-03-31')).toHaveLength(5);
  });
});

describe('planejamento', () => {
  const cats: Category[] = [{ id: 'food', household_id: 'h', name: 'Alimentação', kind: 'expense', color: '', icon: 'tag', is_default: true, created_at: '' }];
  it('exemplo do enunciado: recebe 8.000, gasta 5.000 → 3.000 disponíveis', () => {
    const txs = [tx({ kind: 'income', amount_cents: 800000, date: '2026-05-05' }), tx({ kind: 'expense', amount_cents: 500000, date: '2026-05-06' })];
    const p = monthPlan(txs, '2026-05', 100000);
    expect(p.available).toBe(300000);
    expect(p.missingForGoal).toBe(100000);
    expect(p.canStillSpend).toBe(200000);
  });

  it('considera recorrências previstas e o já guardado', () => {
    const txs = [
      tx({ kind: 'income', amount_cents: 600000, date: '2026-04-05', recurrence: 'monthly' }),
      tx({ kind: 'expense', amount_cents: 200000, date: '2026-04-10', recurrence: 'monthly', category_id: 'food' }),
      tx({ kind: 'reserve_deposit', amount_cents: 50000, date: '2026-05-06' }),
    ];
    const p = monthPlan(txs, '2026-05', 100000);
    expect(p.incomeForecast).toBe(600000);
    expect(p.expenseForecast).toBe(200000);
    expect(p.available).toBe(400000);
    expect(p.saved).toBe(50000);
    expect(p.canStillSave).toBe(350000);
    expect(p.canStillSpend).toBe(400000 - 50000 - 50000);
    const lines = budgetLines(txs, cats, [{ id: 'b', household_id: 'h', category_id: 'food', limit_cents: 150000 }], '2026-05', p.forecasts);
    expect(lines[0].status).toBe('over');
  });

  it('lista contas atrasadas e próximas', () => {
    const txs = [
      tx({ kind: 'expense', amount_cents: 100, date: '2026-06-01', status: 'pending' }),
      tx({ kind: 'expense', amount_cents: 100, date: '2026-06-12', status: 'pending' }),
      tx({ kind: 'expense', amount_cents: 100, date: '2026-07-30', status: 'pending' }),
    ];
    const bills = upcomingBills(txs, 7, '2026-06-10');
    expect(bills.map((b) => b.daysUntil)).toEqual([-9, 2]);
  });
});

describe('parcelamentos e validação', () => {
  it('gera parcelas mensais com soma exata', () => {
    const base = tx({ kind: 'expense', amount_cents: 100000, date: '2026-01-31', description: 'TV' });
    const parts = buildInstallments(base, 3, 'g', true);
    expect(parts.map((p) => p.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
    expect(parts.map((p) => p.status)).toEqual(['paid', 'pending', 'pending']);
    expect(parts.reduce((a, p) => a + p.amount_cents, 0)).toBe(100000);
    expect(parts[1].description).toBe('TV (2/3)');
  });

  it('bloqueia retirada maior que o saldo da Caixinha e transferência para a mesma conta', () => {
    const accounts = [acc('a'), acc('b')];
    const existing = [tx({ kind: 'reserve_deposit', amount_cents: 1000, date: '2026-01-01' })];
    const w = tx({ kind: 'reserve_withdrawal', amount_cents: 2000, date: '2026-01-05' });
    expect(validateTransaction(w, { accounts, transactions: existing }).join()).toMatch(/Saldo insuficiente/);
    const tr = tx({ kind: 'transfer', amount_cents: 100, date: '2026-01-05', to_account_id: 'a' });
    expect(validateTransaction(tr, { accounts, transactions: [] }).join()).toMatch(/diferentes/);
    const neg = tx({ kind: 'expense', amount_cents: 0, date: '2026-01-05' });
    expect(validateTransaction(neg, { accounts, transactions: [] }).join()).toMatch(/maior que zero/);
  });
});

describe('relatórios', () => {
  it('filtra por categoria e tipo sem contar movimentações internas', () => {
    const txs = [
      tx({ kind: 'expense', amount_cents: 1000, date: '2026-02-01', category_id: 'c1' }),
      tx({ kind: 'expense', amount_cents: 500, date: '2026-02-02', category_id: 'c2' }),
      tx({ kind: 'transfer', amount_cents: 9999, date: '2026-02-03', to_account_id: 'b' }),
    ];
    const r = buildReport(txs, [acc('a'), acc('b')], [], { from: '2026-02-01', to: '2026-02-28', categoryId: 'c1', kind: 'all' });
    expect(r.totals.expense).toBe(1000);
    expect(r.rows).toHaveLength(1);
    const all = periodTotals(txs, '2026-02-01', '2026-02-28');
    expect(all.expense).toBe(1500);
    expect(all.income).toBe(0);
  });
});

describe('aposentadoria', () => {
  it('sem juros e sem inflação, patrimônio = aportes', () => {
    const r = simulateRetirement({ currentAge: 30, retirementAge: 31, currentSavings: 0, monthlyContribution: 10000, annualReturnPct: 0, annualInflationPct: 0, desiredMonthlyIncome: 0, lifeExpectancy: 90, adjustContributionForInflation: false });
    expect(r.finalNominal).toBe(120000);
    expect(r.totalContributed).toBe(120000);
    expect(r.totalEarnings).toBe(0);
  });
  it('juros compostos batem com a fórmula de valor futuro', () => {
    const r = simulateRetirement({ currentAge: 30, retirementAge: 40, currentSavings: 1000000, monthlyContribution: 0, annualReturnPct: 10, annualInflationPct: 0, desiredMonthlyIncome: 0, lifeExpectancy: 90, adjustContributionForInflation: false });
    expect(r.finalNominal).toBe(Math.round(1000000 * 1.1 ** 10));
  });
  it('valor real desconta a inflação', () => {
    const r = simulateRetirement({ currentAge: 30, retirementAge: 40, currentSavings: 1000000, monthlyContribution: 0, annualReturnPct: 5, annualInflationPct: 5, desiredMonthlyIncome: 0, lifeExpectancy: 90, adjustContributionForInflation: false });
    expect(Math.abs(r.finalReal - 1000000)).toBeLessThan(5);
    expect(realAnnualPct(10, 4.5)).toBeCloseTo(5.263, 2);
  });
});
