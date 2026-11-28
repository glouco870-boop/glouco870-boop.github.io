import { addMonthsISO, monthKey, shiftMonth } from '@/domain/dates';
import type { Account, Category, ISODate, Transaction } from '@/domain/types';

/**
 * Dados de DEMONSTRAÇÃO — todos marcados com `is_demo = true` e "(exemplo)" nas contas.
 * Podem ser removidos a qualquer momento em Configurações.
 */
export function buildDemoData(householdId: string, categories: Category[], today: ISODate, userId: string | null) {
  const now = new Date().toISOString();
  const cat = (name: string) => categories.find((c) => c.name === name)?.id ?? null;
  const acc = (name: string, type: Account['type'], institution: string, initial: number, color: string): Account => ({
    id: crypto.randomUUID(),
    household_id: householdId,
    name,
    type,
    institution,
    initial_balance_cents: initial,
    color,
    archived: false,
    is_demo: true,
    created_at: now,
  });
  const corrente = acc('Conta corrente (exemplo)', 'checking', 'Banco exemplo', 320000, '#2563eb');
  const digital = acc('Conta digital (exemplo)', 'digital', 'Banco digital exemplo', 150000, '#7c3aed');

  const txs: Transaction[] = [];
  const tx = (p: Partial<Transaction> & Pick<Transaction, 'kind' | 'description' | 'amount_cents' | 'date'>): Transaction => {
    const row: Transaction = {
      id: crypto.randomUUID(),
      household_id: householdId,
      category_id: null,
      account_id: corrente.id,
      to_account_id: null,
      payment_method: null,
      expense_type: null,
      status: 'paid',
      recurrence: 'none',
      recurrence_end: null,
      recurrence_parent_id: null,
      occurrence_date: null,
      installment_group: null,
      installment_number: null,
      installment_total: null,
      notes: 'Dado de demonstração',
      is_demo: true,
      created_by: userId,
      created_at: now,
      updated_at: now,
      ...p,
    };
    txs.push(row);
    return row;
  };

  const thisMonth = monthKey(today);
  const first = shiftMonth(thisMonth, -5);
  const day = (m: string, d: number) => `${m}-${String(d).padStart(2, '0')}`;

  // Modelos recorrentes (registrados uma única vez)
  const salario = tx({ kind: 'income', description: 'Salário', amount_cents: 650000, date: day(first, 5), category_id: cat('Salário'), recurrence: 'monthly' });
  const aluguel = tx({ kind: 'expense', description: 'Aluguel', amount_cents: 210000, date: day(first, 10), category_id: cat('Moradia'), recurrence: 'monthly', expense_type: 'fixed', payment_method: 'Boleto' });
  const internet = tx({ kind: 'expense', description: 'Internet', amount_cents: 11990, date: day(first, 15), category_id: cat('Contas domésticas'), recurrence: 'monthly', expense_type: 'fixed', payment_method: 'Débito automático' });
  const streaming = tx({ kind: 'expense', description: 'Streaming', amount_cents: 3990, date: day(first, 20), category_id: cat('Assinaturas'), recurrence: 'monthly', expense_type: 'fixed', payment_method: 'Cartão de crédito', account_id: digital.id });

  for (let i = 0; i < 6; i++) {
    const m = shiftMonth(first, i);
    const isCurrent = m === thisMonth;
    const past = (d: number) => day(m, d) <= today;
    // Ocorrências lançadas manualmente (meses anteriores e as já vencidas no mês atual)
    for (const [tpl, d] of [[salario, 5], [aluguel, 10], [internet, 15], [streaming, 20]] as const) {
      if (i === 0 || !past(d)) continue;
      tx({ ...tpl, id: crypto.randomUUID(), date: day(m, d), recurrence: 'none', recurrence_parent_id: tpl.id, occurrence_date: day(m, d) });
    }
    if (past(18)) tx({ kind: 'income', description: 'Freelance de design', amount_cents: 80000 + i * 15000, date: day(m, 18), category_id: cat('Freelance'), account_id: digital.id });
    const mercado = [62000, 71000, 58000, 83000, 69000, 54000][i];
    if (past(8)) tx({ kind: 'expense', description: 'Supermercado', amount_cents: mercado, date: day(m, 8), category_id: cat('Alimentação'), expense_type: 'variable', payment_method: 'Cartão de débito' });
    if (past(22)) tx({ kind: 'expense', description: 'Combustível', amount_cents: 28000 + (i % 3) * 4000, date: day(m, 22), category_id: cat('Transporte'), expense_type: 'variable', payment_method: 'Pix' });
    if (past(25)) tx({ kind: 'expense', description: 'Restaurante', amount_cents: 18000 + (i % 2) * 9000, date: day(m, 25), category_id: cat('Lazer'), expense_type: 'variable', payment_method: 'Cartão de crédito', account_id: digital.id });
    if (past(6)) tx({ kind: 'reserve_deposit', description: 'Guardar do salário', amount_cents: 60000, date: day(m, 6), account_id: corrente.id });
    if (i === 3 && past(12)) tx({ kind: 'reserve_withdrawal', description: 'Conserto do carro', amount_cents: 45000, date: day(m, 12), account_id: corrente.id });
    if (i === 2 && past(2)) tx({ kind: 'transfer', description: 'Transferência para conta digital', amount_cents: 50000, date: day(m, 2), account_id: corrente.id, to_account_id: digital.id });
    if (isCurrent) {
      tx({ kind: 'expense', description: 'Consulta médica', amount_cents: 35000, date: addMonthsISO(today, 0), category_id: cat('Saúde'), expense_type: 'variable', status: 'pending', payment_method: 'Pix' });
    }
  }

  // Compra parcelada em 4x (exemplo)
  const group = crypto.randomUUID();
  const start = day(shiftMonth(thisMonth, -1), 14);
  for (let n = 1; n <= 4; n++) {
    const d = addMonthsISO(start, n - 1);
    tx({
      kind: 'expense',
      description: `Geladeira (${n}/4)`,
      amount_cents: 87500,
      date: d,
      category_id: cat('Compras'),
      expense_type: 'variable',
      payment_method: 'Cartão de crédito',
      status: d <= today ? 'paid' : 'pending',
      account_id: digital.id,
      installment_group: group,
      installment_number: n,
      installment_total: 4,
    });
  }

  return { accounts: [corrente, digital], transactions: txs };
}
