import type { FinanceSnapshot, Household } from '@/domain/types';
import { defaultCategoryRows } from './defaults';
import type { Repository, TableName } from './repository';

const STORAGE_KEY = 'gestor-financeiro:v1';
export const LOCAL_HOUSEHOLD_ID = '00000000-0000-4000-8000-000000000001';

type Store = Omit<FinanceSnapshot, 'members'>;

const TABLE_KEY: Record<TableName, keyof Omit<Store, 'household'>> = {
  accounts: 'accounts',
  categories: 'categories',
  transactions: 'transactions',
  budgets: 'budgets',
  retirement_scenarios: 'scenarios',
};

function freshStore(): Store {
  const household: Household = {
    id: LOCAL_HOUSEHOLD_ID,
    name: 'Minha família',
    currency: 'BRL',
    monthly_savings_goal_cents: 0,
    reserve_goal_cents: 0,
    reserve_goal_date: null,
    invite_code: '—',
    created_at: new Date().toISOString(),
  };
  return { household, accounts: [], categories: defaultCategoryRows(LOCAL_HOUSEHOLD_ID), transactions: [], budgets: [], scenarios: [] };
}

/**
 * Persistência no localStorage deste navegador (sem login).
 * Usado quando o Supabase não está configurado — útil para testar antes de configurar a nuvem.
 */
export class LocalRepository implements Repository {
  readonly mode = 'local' as const;

  private read(): Store {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const s = freshStore();
      this.write(s);
      return s;
    }
    return JSON.parse(raw) as Store;
  }

  private write(s: Store) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  }

  async load(): Promise<FinanceSnapshot> {
    const s = this.read();
    return { ...s, members: [] };
  }

  async insert<T extends { id: string }>(table: TableName, rows: T[]) {
    const s = this.read();
    const list = s[TABLE_KEY[table]] as unknown as T[];
    const ids = new Set(list.map((r) => r.id));
    for (const r of rows) {
      if (ids.has(r.id)) throw new Error('duplicate key');
      // Mesma regra de unicidade do banco para ocorrências recorrentes
      const tx = r as unknown as { recurrence_parent_id?: string | null; occurrence_date?: string | null };
      if (table === 'transactions' && tx.recurrence_parent_id) {
        const dup = (list as unknown as typeof tx[]).some((o) => o.recurrence_parent_id === tx.recurrence_parent_id && o.occurrence_date === tx.occurrence_date);
        if (dup) throw new Error('transactions_unique_occurrence');
      }
      list.push(r);
    }
    this.write(s);
  }

  async update(table: TableName, id: string, patch: Record<string, unknown>) {
    const s = this.read();
    const list = s[TABLE_KEY[table]] as unknown as Record<string, unknown>[];
    const idx = list.findIndex((r) => r.id === id);
    if (idx < 0) throw new Error('Registro não encontrado.');
    list[idx] = { ...list[idx], ...patch, ...(table === 'transactions' ? { updated_at: new Date().toISOString() } : {}) };
    this.write(s);
  }

  async remove(table: TableName, ids: string[]) {
    const s = this.read();
    const set = new Set(ids);
    if (table === 'accounts') {
      if (s.transactions.some((t) => (t.account_id && set.has(t.account_id)) || (t.to_account_id && set.has(t.to_account_id)))) {
        throw new Error('violates foreign key');
      }
    }
    if (table === 'categories') {
      s.transactions = s.transactions.map((t) => (t.category_id && set.has(t.category_id) ? { ...t, category_id: null } : t));
      s.budgets = s.budgets.filter((b) => !set.has(b.category_id));
    }
    if (table === 'transactions') {
      s.transactions = s.transactions.map((t) => (t.recurrence_parent_id && set.has(t.recurrence_parent_id) ? { ...t, recurrence_parent_id: null } : t));
    }
    const key = TABLE_KEY[table];
    (s[key] as unknown as { id: string }[]) = (s[key] as unknown as { id: string }[]).filter((r) => !set.has(r.id));
    this.write(s);
  }

  async updateHousehold(_id: string, patch: Partial<Household>) {
    const s = this.read();
    s.household = { ...s.household, ...patch };
    this.write(s);
  }

  async regenerateInviteCode(): Promise<string> {
    throw new Error('Convites estão disponíveis apenas com o Supabase configurado.');
  }

  async replaceAll(_id: string, data: Omit<FinanceSnapshot, 'household' | 'members'>) {
    const s = this.read();
    const fix = <T extends { household_id: string }>(rows: T[]) => rows.map((r) => ({ ...r, household_id: LOCAL_HOUSEHOLD_ID }));
    this.write({
      household: s.household,
      accounts: fix(data.accounts),
      categories: fix(data.categories),
      transactions: fix(data.transactions),
      budgets: fix(data.budgets),
      scenarios: fix(data.scenarios),
    });
  }
}
