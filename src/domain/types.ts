export type Cents = number;
/** Data no formato ISO `YYYY-MM-DD` (sem fuso horário). */
export type ISODate = string;

export type TxKind = 'income' | 'expense' | 'transfer' | 'reserve_deposit' | 'reserve_withdrawal';
export type Recurrence = 'none' | 'weekly' | 'monthly' | 'yearly';
export type TxStatus = 'paid' | 'pending';
export type ExpenseType = 'fixed' | 'variable';
export type AccountType = 'checking' | 'savings' | 'digital' | 'cash' | 'other';
export type CategoryKind = 'income' | 'expense';
export type Currency = 'BRL' | 'USD' | 'EUR';

export interface Household {
  id: string;
  name: string;
  currency: Currency;
  monthly_savings_goal_cents: Cents;
  reserve_goal_cents: Cents;
  reserve_goal_date: ISODate | null;
  invite_code: string;
  created_at: string;
}

export interface Member {
  household_id: string;
  user_id: string;
  display_name: string | null;
  role: 'owner' | 'member';
  joined_at: string;
}

export interface Account {
  id: string;
  household_id: string;
  name: string;
  type: AccountType;
  institution: string | null;
  initial_balance_cents: Cents;
  color: string;
  archived: boolean;
  is_demo: boolean;
  created_at: string;
}

export interface Category {
  id: string;
  household_id: string;
  name: string;
  kind: CategoryKind;
  color: string;
  icon: string;
  is_default: boolean;
  created_at: string;
}

export interface Transaction {
  id: string;
  household_id: string;
  kind: TxKind;
  description: string;
  amount_cents: Cents;
  date: ISODate;
  category_id: string | null;
  account_id: string | null;
  to_account_id: string | null;
  payment_method: string | null;
  expense_type: ExpenseType | null;
  status: TxStatus;
  recurrence: Recurrence;
  recurrence_end: ISODate | null;
  recurrence_parent_id: string | null;
  occurrence_date: ISODate | null;
  installment_group: string | null;
  installment_number: number | null;
  installment_total: number | null;
  notes: string | null;
  is_demo: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Budget {
  id: string;
  household_id: string;
  category_id: string;
  limit_cents: Cents;
}

export interface RetirementParams {
  currentAge: number;
  retirementAge: number;
  currentSavings: Cents;
  monthlyContribution: Cents;
  annualReturnPct: number;
  annualInflationPct: number;
  desiredMonthlyIncome: Cents;
  lifeExpectancy: number;
  /** Corrige o aporte anualmente pela inflação (mantém o esforço constante em termos reais). */
  adjustContributionForInflation: boolean;
}

export interface RetirementScenario {
  id: string;
  household_id: string;
  name: string;
  params: RetirementParams;
  created_at: string;
}

export interface FinanceSnapshot {
  household: Household;
  members: Member[];
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  scenarios: RetirementScenario[];
}

export const PAYMENT_METHODS = [
  'Pix',
  'Cartão de débito',
  'Cartão de crédito',
  'Boleto',
  'Dinheiro',
  'Débito automático',
  'Transferência',
  'Outro',
] as const;

export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  checking: 'Conta corrente',
  savings: 'Poupança',
  digital: 'Conta digital',
  cash: 'Dinheiro em espécie',
  other: 'Outra',
};

export const RECURRENCE_LABEL: Record<Recurrence, string> = {
  none: 'Única',
  weekly: 'Semanal',
  monthly: 'Mensal',
  yearly: 'Anual',
};

export const KIND_LABEL: Record<TxKind, string> = {
  income: 'Receita',
  expense: 'Despesa',
  transfer: 'Transferência',
  reserve_deposit: 'Depósito na Caixinha',
  reserve_withdrawal: 'Retirada da Caixinha',
};
