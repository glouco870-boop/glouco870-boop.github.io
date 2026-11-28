import { reserveNegativeDate } from './balances';
import { formatDate } from './dates';
import { splitCents } from './money';
import { addMonthsISO } from './dates';
import type { Account, Transaction } from './types';

export type TxDraft = Omit<Transaction, 'id' | 'household_id' | 'created_at' | 'updated_at' | 'created_by'>;

export const MAX_AMOUNT_CENTS = 100_000_000_000; // R$ 1 bilhão

const isISODate = (s: string | null | undefined) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** Valida um lançamento contra o restante do livro-caixa. Retorna mensagens de erro (vazio = válido). */
export function validateTransaction(draft: TxDraft, ctx: { accounts: Account[]; transactions: Transaction[]; editingId?: string }): string[] {
  const errors: string[] = [];
  const desc = draft.description?.trim() ?? '';
  if (!desc) errors.push('Informe uma descrição.');
  if (desc.length > 120) errors.push('A descrição pode ter no máximo 120 caracteres.');
  if (!Number.isInteger(draft.amount_cents) || draft.amount_cents <= 0) errors.push('Informe um valor maior que zero.');
  if (draft.amount_cents > MAX_AMOUNT_CENTS) errors.push('Valor acima do limite permitido.');
  if (!isISODate(draft.date)) errors.push('Informe uma data válida.');
  if (draft.notes && draft.notes.length > 500) errors.push('Observações podem ter no máximo 500 caracteres.');

  const accountIds = new Set(ctx.accounts.map((a) => a.id));
  const needsAccount = draft.kind !== 'expense' || draft.status === 'paid';
  if (needsAccount && !draft.account_id) {
    errors.push(
      draft.kind === 'income'
        ? 'Selecione a conta de destino.'
        : draft.kind === 'reserve_deposit'
          ? 'Selecione a conta de origem do depósito.'
          : draft.kind === 'reserve_withdrawal'
            ? 'Selecione a conta que vai receber a retirada.'
            : draft.kind === 'transfer'
              ? 'Selecione a conta de origem.'
              : 'Selecione a conta utilizada.',
    );
  }
  if (draft.account_id && !accountIds.has(draft.account_id)) errors.push('Conta selecionada não existe.');

  if (draft.kind === 'transfer') {
    if (!draft.to_account_id) errors.push('Selecione a conta de destino.');
    else if (!accountIds.has(draft.to_account_id)) errors.push('Conta de destino não existe.');
    if (draft.account_id && draft.account_id === draft.to_account_id) errors.push('Origem e destino precisam ser contas diferentes.');
  }

  if (draft.recurrence !== 'none') {
    if (draft.kind !== 'income' && draft.kind !== 'expense') errors.push('Somente receitas e despesas podem ser recorrentes.');
    if (draft.installment_group) errors.push('Um lançamento não pode ser parcelado e recorrente ao mesmo tempo.');
    if (draft.recurrence_end && isISODate(draft.recurrence_end) && draft.recurrence_end < draft.date) errors.push('O fim da recorrência precisa ser depois da data inicial.');
  }

  if ((draft.kind === 'reserve_withdrawal' || draft.kind === 'reserve_deposit') && errors.length === 0) {
    const others = ctx.transactions.filter((t) => t.id !== ctx.editingId);
    const simulated = [...others, { ...draft, id: '__draft__' } as Transaction];
    const negative = reserveNegativeDate(simulated);
    if (negative) errors.push(`Saldo insuficiente na Caixinha: com esta movimentação ela ficaria negativa em ${formatDate(negative)}.`);
  }

  return errors;
}

/** Valida a exclusão/edição de um depósito para a Caixinha não ficar negativa. */
export function reserveStaysValid(transactions: Transaction[], removeIds: string[]): string | null {
  const remaining = transactions.filter((t) => !removeIds.includes(t.id));
  const neg = reserveNegativeDate(remaining);
  return neg ? `Esta ação deixaria a Caixinha negativa em ${formatDate(neg)}. Exclua ou ajuste as retiradas antes.` : null;
}

/** Gera as parcelas de uma compra parcelada a partir do valor total. */
export function buildInstallments(draft: TxDraft, count: number, groupId: string, firstPaid: boolean): TxDraft[] {
  const parts = splitCents(draft.amount_cents, count);
  return parts.map((amount, i) => ({
    ...draft,
    description: `${draft.description.trim()} (${i + 1}/${count})`,
    amount_cents: amount,
    date: addMonthsISO(draft.date, i),
    status: i === 0 && firstPaid ? 'paid' : 'pending',
    recurrence: 'none',
    recurrence_end: null,
    installment_group: groupId,
    installment_number: i + 1,
    installment_total: count,
  }));
}

export function validateAccount(a: { name: string; initial_balance_cents: number }, existing: Account[], editingId?: string): string[] {
  const errors: string[] = [];
  const name = a.name.trim();
  if (!name) errors.push('Informe o nome da conta.');
  if (name.length > 60) errors.push('Nome muito longo (máx. 60).');
  if (existing.some((e) => e.id !== editingId && e.name.trim().toLowerCase() === name.toLowerCase())) errors.push('Já existe uma conta com esse nome.');
  if (!Number.isInteger(a.initial_balance_cents) || Math.abs(a.initial_balance_cents) > MAX_AMOUNT_CENTS) errors.push('Saldo inicial inválido.');
  return errors;
}
