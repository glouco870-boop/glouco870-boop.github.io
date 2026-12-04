import { create } from 'zustand';
import { friendlyError, type Repository } from '@/data/repository';
import { buildDemoData } from '@/data/demo';
import { reserveStaysValid, validateAccount, validateTransaction, buildInstallments, type TxDraft } from '@/domain/validation';
import type { VirtualOccurrence } from '@/domain/recurrence';
import { setActiveCurrency } from '@/domain/money';
import type { Account, Budget, Category, FinanceSnapshot, Household, RetirementParams, RetirementScenario, Transaction, TxStatus } from '@/domain/types';
import { todayISO } from '@/domain/dates';
import { dedupeKey, type ImportRow } from '@/domain/sheetImport';
import { HISTORY_ACCOUNT_NAME, HOUSE_ACCOUNT_NAME, IMPORT_CATEGORY_STYLE } from '@/data/defaults';

type Status = 'idle' | 'loading' | 'ready' | 'error';

export type Result = { ok: true } | { ok: false; errors: string[] };
const fail = (e: unknown): Result => ({ ok: false, errors: [friendlyError(e)] });
const ok: Result = { ok: true };

interface FinanceState extends Omit<FinanceSnapshot, 'household'> {
  household: Household | null;
  status: Status;
  error: string | null;
  repo: Repository | null;
  userId: string | null;

  init(repo: Repository, householdId: string, userId: string | null): Promise<void>;
  reload(): Promise<void>;
  reset(): void;

  saveTransaction(draft: TxDraft, editingId?: string): Promise<Result>;
  saveInstallments(draft: TxDraft, count: number, firstPaid: boolean): Promise<Result>;
  launchOccurrence(occ: VirtualOccurrence, overrides?: Partial<TxDraft>): Promise<Result>;
  setTransactionStatus(id: string, status: TxStatus): Promise<Result>;
  deleteTransactions(ids: string[]): Promise<Result>;

  saveAccount(a: Pick<Account, 'name' | 'type' | 'institution' | 'initial_balance_cents' | 'color'> & { archived?: boolean }, editingId?: string): Promise<Result>;
  deleteAccount(id: string): Promise<Result>;

  saveCategory(c: Pick<Category, 'name' | 'kind' | 'color' | 'icon'>, editingId?: string): Promise<Result>;
  deleteCategory(id: string): Promise<Result>;
  saveBudget(categoryId: string, limitCents: number | null): Promise<Result>;

  updateHousehold(patch: Partial<Household>): Promise<Result>;
  regenerateInvite(): Promise<Result>;

  saveScenario(name: string, params: RetirementParams, editingId?: string): Promise<Result>;
  deleteScenario(id: string): Promise<Result>;

  loadDemo(): Promise<Result>;
  clearDemo(): Promise<Result>;
  restore(data: Omit<FinanceSnapshot, 'household' | 'members'>): Promise<Result>;

  /**
   * Importa despesas de uma planilha. Com `history`, os lançamentos vão para uma conta arquivada
   * cujo saldo inicial é ajustado para compensar, de modo que os saldos reais não mudam.
   */
  importSheetExpenses(rows: ImportRow[], target: { accountId: string } | { history: true }, sourceName: string): Promise<Result & { imported?: number }>;
}

const empty = { household: null, members: [], accounts: [], categories: [], transactions: [], budgets: [], scenarios: [] };
const now = () => new Date().toISOString();

export const useFinance = create<FinanceState>((set, get) => {
  /** Garante que existe um repositório e uma família carregados. */
  const ctx = () => {
    const { repo, household } = get();
    if (!repo || !household) throw new Error('Dados ainda não carregados.');
    return { repo, hid: household.id };
  };

  const baseTx = (): Pick<Transaction, 'household_id' | 'created_at' | 'updated_at' | 'created_by'> => ({
    household_id: ctx().hid,
    created_at: now(),
    updated_at: now(),
    created_by: get().userId,
  });

  const normalize = (d: TxDraft): TxDraft => ({
    ...d,
    description: d.description.trim(),
    notes: d.notes?.trim() || null,
    // Campos que não se aplicam ao tipo são limpos para manter o banco coerente
    to_account_id: d.kind === 'transfer' ? d.to_account_id : null,
    category_id: d.kind === 'income' || d.kind === 'expense' ? d.category_id : null,
    expense_type: d.kind === 'expense' ? d.expense_type : null,
    payment_method: d.kind === 'expense' ? d.payment_method : null,
    status: d.kind === 'expense' || d.kind === 'income' ? d.status : 'paid',
    recurrence: d.kind === 'income' || d.kind === 'expense' ? d.recurrence : 'none',
    recurrence_end: d.recurrence !== 'none' ? d.recurrence_end || null : null,
  });

  /**
   * A família não precisa cadastrar contas: quando não há nenhuma ativa, o app cria (ou reativa) a conta "Casa"
   * e usa ela por baixo dos panos, só para o saldo fechar.
   */
  const ensureHouseAccount = async (): Promise<string> => {
    const { repo, hid } = ctx();
    const active = get().accounts.find((a) => !a.archived);
    if (active) return active.id;
    const old = get().accounts.find((a) => a.name === HOUSE_ACCOUNT_NAME);
    if (old) {
      await repo.update('accounts', old.id, { archived: false });
      set({ accounts: get().accounts.map((a) => (a.id === old.id ? { ...a, archived: false } : a)) });
      return old.id;
    }
    const row: Account = { id: crypto.randomUUID(), household_id: hid, name: HOUSE_ACCOUNT_NAME, type: 'other', institution: null, initial_balance_cents: 0, color: '#5b21b6', archived: false, is_demo: false, created_at: now() };
    await repo.insert('accounts', [row]);
    set({ accounts: [...get().accounts, row] });
    return row.id;
  };

  /** Preenche a conta quando o lançamento precisa de uma e a pessoa não escolheu. */
  const withAccount = async (d: TxDraft): Promise<TxDraft> => {
    const needs = d.kind !== 'transfer' && (d.kind !== 'expense' || d.status === 'paid');
    return needs && !d.account_id ? { ...d, account_id: await ensureHouseAccount() } : d;
  };

  return {
    ...empty,
    status: 'idle',
    error: null,
    repo: null,
    userId: null,

    async init(repo, householdId, userId) {
      set({ status: 'loading', repo, userId, error: null });
      try {
        const snap = await repo.load(householdId);
        setActiveCurrency(snap.household.currency);
        set({ ...snap, status: 'ready' });
      } catch (e) {
        set({ status: 'error', error: friendlyError(e) });
      }
    },

    async reload() {
      const { repo, household, userId } = get();
      if (!repo || !household) return;
      try {
        const snap = await repo.load(household.id);
        setActiveCurrency(snap.household.currency);
        set({ ...snap, status: 'ready', userId });
      } catch (e) {
        set({ error: friendlyError(e) });
      }
    },

    reset: () => set({ ...empty, status: 'idle', repo: null, userId: null, error: null }),

    async saveTransaction(draft, editingId) {
      try {
        const { repo } = ctx();
        const d = await withAccount(normalize(draft));
        const errors = validateTransaction(d, { accounts: get().accounts, transactions: get().transactions, editingId });
        if (errors.length) return { ok: false, errors };
        if (editingId) {
          const prev = get().transactions.find((t) => t.id === editingId);
          if (!prev) return { ok: false, errors: ['Lançamento não encontrado.'] };
          await repo.update('transactions', editingId, { ...d });
          set({ transactions: get().transactions.map((t) => (t.id === editingId ? { ...t, ...d, updated_at: now() } : t)) });
        } else {
          const row: Transaction = { ...baseTx(), ...d, id: crypto.randomUUID() };
          await repo.insert('transactions', [row]);
          set({ transactions: [...get().transactions, row] });
        }
        return ok;
      } catch (e) {
        return fail(e);
      }
    },

    async saveInstallments(draft, count, firstPaid) {
      try {
        const { repo } = ctx();
        if (!Number.isInteger(count) || count < 2 || count > 120) return { ok: false, errors: ['Número de parcelas deve ser entre 2 e 120.'] };
        const d = firstPaid ? await withAccount(normalize({ ...draft, recurrence: 'none', status: 'paid' })) : normalize({ ...draft, recurrence: 'none' });
        if (d.amount_cents < count) return { ok: false, errors: ['Valor muito baixo para o número de parcelas.'] };
        const errors = validateTransaction({ ...d, status: firstPaid ? 'paid' : 'pending' }, { accounts: get().accounts, transactions: get().transactions });
        if (errors.length) return { ok: false, errors };
        const group = crypto.randomUUID();
        const rows: Transaction[] = buildInstallments(d, count, group, firstPaid).map((p) => ({ ...baseTx(), ...p, id: crypto.randomUUID() }));
        await repo.insert('transactions', rows);
        set({ transactions: [...get().transactions, ...rows] });
        return ok;
      } catch (e) {
        return fail(e);
      }
    },

    async launchOccurrence(occ, overrides = {}) {
      try {
        const { repo } = ctx();
        const tpl = occ.template;
        if (get().transactions.some((t) => t.recurrence_parent_id === tpl.id && t.occurrence_date === occ.date)) {
          return { ok: false, errors: ['Esta ocorrência já foi lançada.'] };
        }
        const d = await withAccount(normalize({
          ...tpl,
          date: occ.date,
          status: tpl.kind === 'expense' ? 'paid' : 'paid',
          ...overrides,
          recurrence: 'none',
          recurrence_end: null,
          installment_group: null,
          installment_number: null,
          installment_total: null,
          is_demo: tpl.is_demo,
        }));
        const errors = validateTransaction(d, { accounts: get().accounts, transactions: get().transactions });
        if (errors.length) return { ok: false, errors };
        const row: Transaction = { ...baseTx(), ...d, recurrence_parent_id: tpl.id, occurrence_date: occ.date, id: crypto.randomUUID() };
        await repo.insert('transactions', [row]);
        set({ transactions: [...get().transactions, row] });
        return ok;
      } catch (e) {
        return fail(e);
      }
    },

    async setTransactionStatus(id, status) {
      try {
        const { repo } = ctx();
        const tx = get().transactions.find((t) => t.id === id);
        if (!tx) return { ok: false, errors: ['Lançamento não encontrado.'] };
        const account_id = status === 'paid' && !tx.account_id ? await ensureHouseAccount() : tx.account_id;
        await repo.update('transactions', id, { status, account_id });
        set({ transactions: get().transactions.map((t) => (t.id === id ? { ...t, status, account_id } : t)) });
        return ok;
      } catch (e) {
        return fail(e);
      }
    },

    async deleteTransactions(ids) {
      try {
        const { repo } = ctx();
        const err = reserveStaysValid(get().transactions, ids);
        if (err) return { ok: false, errors: [err] };
        await repo.remove('transactions', ids);
        const set_ = new Set(ids);
        set({
          transactions: get()
            .transactions.filter((t) => !set_.has(t.id))
            .map((t) => (t.recurrence_parent_id && set_.has(t.recurrence_parent_id) ? { ...t, recurrence_parent_id: null } : t)),
        });
        return ok;
      } catch (e) {
        return fail(e);
      }
    },

    async saveAccount(a, editingId) {
      try {
        const { repo, hid } = ctx();
        const errors = validateAccount(a, get().accounts, editingId);
        if (errors.length) return { ok: false, errors };
        const clean = { ...a, name: a.name.trim(), institution: a.institution?.trim() || null };
        if (editingId) {
          await repo.update('accounts', editingId, clean);
          set({ accounts: get().accounts.map((x) => (x.id === editingId ? { ...x, ...clean } : x)) });
        } else {
          const row: Account = { archived: false, is_demo: false, ...clean, id: crypto.randomUUID(), household_id: hid, created_at: now() };
          await repo.insert('accounts', [row]);
          set({ accounts: [...get().accounts, row] });
        }
        return ok;
      } catch (e) {
        return fail(e);
      }
    },

    async deleteAccount(id) {
      try {
        const { repo } = ctx();
        if (get().transactions.some((t) => t.account_id === id || t.to_account_id === id)) {
          return { ok: false, errors: ['Esta conta possui movimentações. Arquive-a em vez de excluir, para preservar o histórico.'] };
        }
        await repo.remove('accounts', [id]);
        set({ accounts: get().accounts.filter((a) => a.id !== id) });
        return ok;
      } catch (e) {
        return fail(e);
      }
    },

    async saveCategory(c, editingId) {
      try {
        const { repo, hid } = ctx();
        const name = c.name.trim();
        if (!name) return { ok: false, errors: ['Informe o nome da categoria.'] };
        if (name.length > 40) return { ok: false, errors: ['Nome muito longo (máx. 40).'] };
        if (get().categories.some((x) => x.id !== editingId && x.kind === c.kind && x.name.toLowerCase() === name.toLowerCase())) {
          return { ok: false, errors: ['Já existe uma categoria com esse nome.'] };
        }
        if (editingId) {
          await repo.update('categories', editingId, { name, color: c.color, icon: c.icon });
          set({ categories: get().categories.map((x) => (x.id === editingId ? { ...x, name, color: c.color, icon: c.icon } : x)) });
        } else {
          const row: Category = { ...c, name, id: crypto.randomUUID(), household_id: hid, is_default: false, created_at: now() };
          await repo.insert('categories', [row]);
          set({ categories: [...get().categories, row] });
        }
        return ok;
      } catch (e) {
        return fail(e);
      }
    },

    async deleteCategory(id) {
      try {
        const { repo } = ctx();
        await repo.remove('categories', [id]);
        set({
          categories: get().categories.filter((c) => c.id !== id),
          budgets: get().budgets.filter((b) => b.category_id !== id),
          transactions: get().transactions.map((t) => (t.category_id === id ? { ...t, category_id: null } : t)),
        });
        return ok;
      } catch (e) {
        return fail(e);
      }
    },

    async saveBudget(categoryId, limitCents) {
      try {
        const { repo, hid } = ctx();
        const existing = get().budgets.find((b) => b.category_id === categoryId);
        if (limitCents == null) {
          if (existing) {
            await repo.remove('budgets', [existing.id]);
            set({ budgets: get().budgets.filter((b) => b.id !== existing.id) });
          }
          return ok;
        }
        if (!Number.isInteger(limitCents) || limitCents < 0) return { ok: false, errors: ['Limite inválido.'] };
        if (existing) {
          await repo.update('budgets', existing.id, { limit_cents: limitCents });
          set({ budgets: get().budgets.map((b) => (b.id === existing.id ? { ...b, limit_cents: limitCents } : b)) });
        } else {
          const row: Budget = { id: crypto.randomUUID(), household_id: hid, category_id: categoryId, limit_cents: limitCents };
          await repo.insert('budgets', [row]);
          set({ budgets: [...get().budgets, row] });
        }
        return ok;
      } catch (e) {
        return fail(e);
      }
    },

    async updateHousehold(patch) {
      try {
        const { repo, hid } = ctx();
        if (patch.name !== undefined && !patch.name.trim()) return { ok: false, errors: ['Informe o nome da família.'] };
        await repo.updateHousehold(hid, patch);
        const household = { ...get().household!, ...patch };
        setActiveCurrency(household.currency);
        set({ household });
        return ok;
      } catch (e) {
        return fail(e);
      }
    },

    async regenerateInvite() {
      try {
        const { repo, hid } = ctx();
        const code = await repo.regenerateInviteCode(hid);
        set({ household: { ...get().household!, invite_code: code } });
        return ok;
      } catch (e) {
        return fail(e);
      }
    },

    async saveScenario(name, params, editingId) {
      try {
        const { repo, hid } = ctx();
        const n = name.trim();
        if (!n) return { ok: false, errors: ['Dê um nome ao cenário.'] };
        if (editingId) {
          await repo.update('retirement_scenarios', editingId, { name: n, params });
          set({ scenarios: get().scenarios.map((s) => (s.id === editingId ? { ...s, name: n, params } : s)) });
        } else {
          const row: RetirementScenario = { id: crypto.randomUUID(), household_id: hid, name: n, params, created_at: now() };
          await repo.insert('retirement_scenarios', [row]);
          set({ scenarios: [...get().scenarios, row] });
        }
        return ok;
      } catch (e) {
        return fail(e);
      }
    },

    async deleteScenario(id) {
      try {
        const { repo } = ctx();
        await repo.remove('retirement_scenarios', [id]);
        set({ scenarios: get().scenarios.filter((s) => s.id !== id) });
        return ok;
      } catch (e) {
        return fail(e);
      }
    },

    async loadDemo() {
      try {
        const { repo, hid } = ctx();
        if (get().transactions.some((t) => t.is_demo)) return { ok: false, errors: ['Os dados de demonstração já estão carregados.'] };
        const { accounts, transactions } = buildDemoData(hid, get().categories, todayISO(), get().userId);
        await repo.insert('accounts', accounts);
        await repo.insert('transactions', transactions);
        set({ accounts: [...get().accounts, ...accounts], transactions: [...get().transactions, ...transactions] });
        return ok;
      } catch (e) {
        return fail(e);
      }
    },

    async clearDemo() {
      try {
        const { repo } = ctx();
        const demoTx = get().transactions.filter((t) => t.is_demo).map((t) => t.id);
        const remaining = get().transactions.filter((t) => !t.is_demo);
        const demoAccounts = get().accounts.filter((a) => a.is_demo);
        const removableAccounts = demoAccounts.filter((a) => !remaining.some((t) => t.account_id === a.id || t.to_account_id === a.id)).map((a) => a.id);
        await repo.remove('transactions', demoTx);
        if (removableAccounts.length) await repo.remove('accounts', removableAccounts);
        set({
          transactions: remaining.map((t) => (t.recurrence_parent_id && demoTx.includes(t.recurrence_parent_id) ? { ...t, recurrence_parent_id: null } : t)),
          accounts: get().accounts.filter((a) => !removableAccounts.includes(a.id)),
        });
        const kept = demoAccounts.length - removableAccounts.length;
        if (kept > 0) return { ok: false, errors: [`Dados de demonstração removidos. ${kept} conta(s) de exemplo foram mantidas porque têm lançamentos reais.`] };
        return ok;
      } catch (e) {
        return fail(e);
      }
    },

    async importSheetExpenses(rows, target, sourceName) {
      try {
        const { repo, hid } = ctx();
        const state = get();
        const existing = new Set(state.transactions.filter((t) => t.kind === 'expense' && !t.is_demo).map((t) => dedupeKey(t.date, t.description, t.amount_cents)));
        const toAdd = rows.filter((r) => {
          const k = dedupeKey(r.date, r.description, r.amount_cents);
          if (existing.has(k)) return false;
          existing.add(k);
          return true;
        });
        if (!toAdd.length) return { ok: false, errors: ['Nada novo para importar: esses lançamentos já existem.'] };

        // Categorias: reaproveita as existentes pelo nome; cria as que faltarem.
        const newCategories: Category[] = [];
        const categoryId = (name: string) => {
          const found = [...state.categories, ...newCategories].find((c) => c.kind === 'expense' && c.name.toLowerCase() === name.toLowerCase());
          if (found) return found.id;
          const style = IMPORT_CATEGORY_STYLE[name] ?? { color: '#78716c', icon: 'tag' };
          const row: Category = { id: crypto.randomUUID(), household_id: hid, name, kind: 'expense', ...style, is_default: false, created_at: now() };
          newCategories.push(row);
          return row.id;
        };

        // Conta
        let account: Account | undefined;
        let newAccount: Account | null = null;
        if ('accountId' in target) {
          account = state.accounts.find((a) => a.id === target.accountId);
          if (!account) return { ok: false, errors: ['Conta selecionada não existe.'] };
        } else {
          account = state.accounts.find((a) => a.name === HISTORY_ACCOUNT_NAME);
          if (!account) {
            newAccount = { id: crypto.randomUUID(), household_id: hid, name: HISTORY_ACCOUNT_NAME, type: 'other', institution: null, initial_balance_cents: 0, color: '#78716c', archived: true, is_demo: false, created_at: now() };
            account = newAccount;
          }
        }

        const accounts = newAccount ? [...state.accounts, newAccount] : state.accounts;
        const txRows: Transaction[] = [];
        for (const r of toAdd) {
          const d = normalize({
            kind: 'expense',
            description: r.description,
            amount_cents: r.amount_cents,
            date: r.date,
            category_id: categoryId(r.categoryName),
            account_id: account.id,
            to_account_id: null,
            payment_method: null,
            expense_type: r.expenseType,
            status: 'paid',
            recurrence: 'none',
            recurrence_end: null,
            recurrence_parent_id: null,
            occurrence_date: null,
            installment_group: null,
            installment_number: null,
            installment_total: null,
            notes: `Importado de ${sourceName}`.slice(0, 500),
            is_demo: false,
          });
          const errors = validateTransaction(d, { accounts, transactions: state.transactions });
          if (errors.length) return { ok: false, errors: [`${r.description} (${r.date}): ${errors[0]}`] };
          txRows.push({ ...baseTx(), ...d, id: crypto.randomUUID() });
        }

        if (newCategories.length) await repo.insert('categories', newCategories);
        if (newAccount) await repo.insert('accounts', [newAccount]);
        await repo.insert('transactions', txRows);

        let finalAccounts = accounts;
        if (!('accountId' in target)) {
          // Compensa as despesas importadas: a conta de histórico continua com saldo zero.
          const total = txRows.reduce((a, t) => a + t.amount_cents, 0);
          const initial = account.initial_balance_cents + total;
          await repo.update('accounts', account.id, { initial_balance_cents: initial });
          finalAccounts = accounts.map((a) => (a.id === account!.id ? { ...a, initial_balance_cents: initial } : a));
        }

        set({
          categories: [...state.categories, ...newCategories],
          accounts: finalAccounts,
          transactions: [...get().transactions, ...txRows],
        });
        return { ok: true, imported: txRows.length };
      } catch (e) {
        return fail(e);
      }
    },

    async restore(data) {
      try {
        const { repo, hid } = ctx();
        await repo.replaceAll(hid, data);
        await get().reload();
        return ok;
      } catch (e) {
        return fail(e);
      }
    },
  };
});
