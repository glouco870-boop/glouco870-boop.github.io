import type { Account, Cents, ISODate, Transaction } from './types';

/**
 * Efeito de um lançamento no saldo de uma conta.
 * Somente lançamentos pagos/recebidos movimentam saldo.
 */
export function accountEffect(tx: Transaction, accountId: string): Cents {
  if (tx.status !== 'paid') return 0;
  switch (tx.kind) {
    case 'income':
      return tx.account_id === accountId ? tx.amount_cents : 0;
    case 'expense':
      return tx.account_id === accountId ? -tx.amount_cents : 0;
    case 'transfer':
      return (tx.to_account_id === accountId ? tx.amount_cents : 0) - (tx.account_id === accountId ? tx.amount_cents : 0);
    case 'reserve_deposit':
      return tx.account_id === accountId ? -tx.amount_cents : 0;
    case 'reserve_withdrawal':
      return tx.account_id === accountId ? tx.amount_cents : 0;
  }
}

/** Saldo de uma conta (opcionalmente até uma data, inclusive). */
export function accountBalance(account: Account, txs: Transaction[], upTo?: ISODate): Cents {
  let total = account.initial_balance_cents;
  for (const tx of txs) {
    if (upTo && tx.date > upTo) continue;
    total += accountEffect(tx, account.id);
  }
  return total;
}

export function accountBalances(accounts: Account[], txs: Transaction[], upTo?: ISODate): Map<string, Cents> {
  const map = new Map<string, Cents>();
  for (const a of accounts) map.set(a.id, a.initial_balance_cents);
  for (const tx of txs) {
    if (upTo && tx.date > upTo) continue;
    if (tx.status !== 'paid') continue;
    for (const id of [tx.account_id, tx.to_account_id]) {
      if (id && map.has(id) && !(id === tx.to_account_id && id === tx.account_id)) {
        map.set(id, map.get(id)! + accountEffect(tx, id));
      }
    }
  }
  return map;
}

/** Saldo total disponível nas contas (não inclui a Caixinha). */
export function totalAvailable(accounts: Account[], txs: Transaction[], upTo?: ISODate): Cents {
  const balances = accountBalances(accounts, txs, upTo);
  let total = 0;
  for (const a of accounts) total += balances.get(a.id) ?? 0;
  return total;
}

/** Efeito de um lançamento na Caixinha da Família. */
export const reserveEffect = (tx: Transaction): Cents =>
  tx.kind === 'reserve_deposit' ? tx.amount_cents : tx.kind === 'reserve_withdrawal' ? -tx.amount_cents : 0;

export function reserveBalance(txs: Transaction[], upTo?: ISODate): Cents {
  let total = 0;
  for (const tx of txs) {
    if (upTo && tx.date > upTo) continue;
    total += reserveEffect(tx);
  }
  return total;
}

export function reserveTotals(txs: Transaction[]) {
  let deposited = 0;
  let withdrawn = 0;
  for (const tx of txs) {
    if (tx.kind === 'reserve_deposit') deposited += tx.amount_cents;
    else if (tx.kind === 'reserve_withdrawal') withdrawn += tx.amount_cents;
  }
  return { deposited, withdrawn, balance: deposited - withdrawn };
}

/**
 * Verifica se a Caixinha fica negativa em algum momento da linha do tempo.
 * Retorna a primeira data em que isso acontece, ou null.
 */
export function reserveNegativeDate(txs: Transaction[]): ISODate | null {
  const movements = txs
    .filter((t) => t.kind === 'reserve_deposit' || t.kind === 'reserve_withdrawal')
    .sort((a, b) => (a.date === b.date ? (a.kind === 'reserve_deposit' ? -1 : 1) : a.date < b.date ? -1 : 1));
  let running = 0;
  for (const m of movements) {
    running += reserveEffect(m);
    if (running < 0) return m.date;
  }
  return null;
}
