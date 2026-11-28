import type { SupabaseClient } from '@supabase/supabase-js';
import type { Account, Budget, Category, FinanceSnapshot, Household, Member, RetirementScenario, Transaction } from '@/domain/types';
import type { Repository, TableName } from './repository';

const CHUNK = 500;

/** Persistência no Supabase (Postgres + RLS). Todas as consultas são filtradas pela família. */
export class SupabaseRepository implements Repository {
  readonly mode = 'supabase' as const;
  constructor(private readonly db: SupabaseClient) {}

  private async all<T>(table: string, householdId: string, order = 'created_at'): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await this.db.from(table).select('*').eq('household_id', householdId).order(order).range(from, from + 999);
      if (error) throw error;
      out.push(...(data as T[]));
      if (!data || data.length < 1000) break;
    }
    return out;
  }

  async load(householdId: string): Promise<FinanceSnapshot> {
    const { data: household, error } = await this.db.from('households').select('*').eq('id', householdId).single();
    if (error) throw error;
    const [members, accounts, categories, transactions, budgets, scenarios] = await Promise.all([
      this.all<Member>('household_members', householdId, 'joined_at'),
      this.all<Account>('accounts', householdId),
      this.all<Category>('categories', householdId),
      this.all<Transaction>('transactions', householdId),
      this.all<Budget>('budgets', householdId, 'id'),
      this.all<RetirementScenario>('retirement_scenarios', householdId),
    ]);
    return { household: household as Household, members, accounts, categories, transactions, budgets, scenarios };
  }

  async insert<T extends { id: string }>(table: TableName, rows: T[]) {
    for (let i = 0; i < rows.length; i += CHUNK) {
      const { error } = await this.db.from(table).insert(rows.slice(i, i + CHUNK));
      if (error) throw error;
    }
  }

  async update(table: TableName, id: string, patch: Record<string, unknown>) {
    const { error } = await this.db.from(table).update(patch).eq('id', id);
    if (error) throw error;
  }

  async remove(table: TableName, ids: string[]) {
    for (let i = 0; i < ids.length; i += CHUNK) {
      const { error } = await this.db.from(table).delete().in('id', ids.slice(i, i + CHUNK));
      if (error) throw error;
    }
  }

  async updateHousehold(householdId: string, patch: Partial<Household>) {
    const { id: _id, invite_code: _code, created_at: _c, ...safe } = patch;
    const { error } = await this.db.from('households').update(safe).eq('id', householdId);
    if (error) throw error;
  }

  async regenerateInviteCode(householdId: string): Promise<string> {
    const { data, error } = await this.db.rpc('regenerate_invite_code', { p_household: householdId });
    if (error) throw error;
    return data as string;
  }

  async replaceAll(householdId: string, data: Omit<FinanceSnapshot, 'household' | 'members'>) {
    const del = async (table: string) => {
      const { error } = await this.db.from(table).delete().eq('household_id', householdId);
      if (error) throw error;
    };
    await del('transactions');
    await del('budgets');
    await del('retirement_scenarios');
    await del('categories');
    await del('accounts');
    const fix = <T extends { household_id: string }>(rows: T[]) => rows.map((r) => ({ ...r, household_id: householdId }));
    await this.insert('accounts', fix(data.accounts));
    await this.insert('categories', fix(data.categories));
    // Modelos recorrentes antes das ocorrências (chave estrangeira recurrence_parent_id)
    const txs = fix(data.transactions)
      .map(({ created_by: _cb, ...t }) => t as Transaction)
      .sort((a, b) => Number(!!a.recurrence_parent_id) - Number(!!b.recurrence_parent_id));
    await this.insert('transactions', txs);
    await this.insert('budgets', fix(data.budgets));
    await this.insert('retirement_scenarios', fix(data.scenarios));
  }
}
