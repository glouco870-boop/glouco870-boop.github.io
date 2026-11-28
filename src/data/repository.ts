import type { FinanceSnapshot, Household } from '@/domain/types';

export type TableName = 'accounts' | 'categories' | 'transactions' | 'budgets' | 'retirement_scenarios';

/**
 * Contrato de acesso a dados. As regras de negócio nunca falam diretamente com o banco:
 * o mesmo código funciona com Supabase (produção) ou localStorage (modo local).
 */
export interface Repository {
  readonly mode: 'local' | 'supabase';
  load(householdId: string): Promise<FinanceSnapshot>;
  insert<T extends { id: string }>(table: TableName, rows: T[]): Promise<void>;
  update(table: TableName, id: string, patch: Record<string, unknown>): Promise<void>;
  remove(table: TableName, ids: string[]): Promise<void>;
  updateHousehold(householdId: string, patch: Partial<Household>): Promise<void>;
  regenerateInviteCode(householdId: string): Promise<string>;
  /** Substitui todos os dados da família (restauração de backup). */
  replaceAll(householdId: string, data: Omit<FinanceSnapshot, 'household' | 'members'>): Promise<void>;
}

export class RepositoryError extends Error {}

/** Converte erros técnicos em mensagens compreensíveis. */
export function friendlyError(err: unknown): string {
  const msg = err instanceof Error ? err.message : typeof err === 'object' && err && 'message' in err ? String((err as { message: unknown }).message) : String(err);
  if (/transactions_unique_occurrence|duplicate key/i.test(msg)) return 'Este lançamento já foi registrado (duplicidade evitada).';
  if (/foreign key|violates foreign key|restrict/i.test(msg)) return 'Não é possível concluir: existem lançamentos vinculados a este registro.';
  if (/row-level security|permission denied/i.test(msg)) return 'Você não tem permissão para esta operação.';
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return 'Sem conexão com o servidor. Verifique sua internet e tente novamente.';
  if (/QuotaExceeded/i.test(msg)) return 'O armazenamento do navegador está cheio.';
  return msg || 'Ocorreu um erro inesperado.';
}
