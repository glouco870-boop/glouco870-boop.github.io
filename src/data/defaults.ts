import type { Category, CategoryKind } from '@/domain/types';

export const DEFAULT_CATEGORIES: { name: string; kind: CategoryKind; color: string; icon: string }[] = [
  { name: 'Moradia', kind: 'expense', color: '#7c3aed', icon: 'home' },
  { name: 'Alimentação', kind: 'expense', color: '#ea580c', icon: 'utensils' },
  { name: 'Transporte', kind: 'expense', color: '#0284c7', icon: 'car' },
  { name: 'Saúde', kind: 'expense', color: '#e11d48', icon: 'heart-pulse' },
  { name: 'Educação', kind: 'expense', color: '#4f46e5', icon: 'graduation-cap' },
  { name: 'Lazer', kind: 'expense', color: '#db2777', icon: 'party-popper' },
  { name: 'Assinaturas', kind: 'expense', color: '#0d9488', icon: 'repeat' },
  { name: 'Compras', kind: 'expense', color: '#ca8a04', icon: 'shopping-bag' },
  { name: 'Contas domésticas', kind: 'expense', color: '#2563eb', icon: 'zap' },
  { name: 'Outros', kind: 'expense', color: '#78716c', icon: 'tag' },
  { name: 'Salário', kind: 'income', color: '#059669', icon: 'briefcase' },
  { name: 'Renda extra', kind: 'income', color: '#16a34a', icon: 'sparkles' },
  { name: 'Freelance', kind: 'income', color: '#0891b2', icon: 'laptop' },
  { name: 'Benefícios', kind: 'income', color: '#65a30d', icon: 'gift' },
  { name: 'Outros recebimentos', kind: 'income', color: '#78716c', icon: 'tag' },
];

export const defaultCategoryRows = (householdId: string): Category[] =>
  DEFAULT_CATEGORIES.map((c) => ({
    ...c,
    id: crypto.randomUUID(),
    household_id: householdId,
    is_default: true,
    created_at: new Date().toISOString(),
  }));

export const CATEGORY_COLORS = ['#7c3aed', '#4f46e5', '#2563eb', '#0284c7', '#0891b2', '#0d9488', '#059669', '#16a34a', '#65a30d', '#ca8a04', '#ea580c', '#e11d48', '#db2777', '#9333ea', '#78716c'];

export const CATEGORY_ICONS = [
  'tag', 'home', 'utensils', 'car', 'heart-pulse', 'graduation-cap', 'party-popper', 'repeat', 'shopping-bag', 'zap',
  'briefcase', 'sparkles', 'laptop', 'gift', 'baby', 'dog', 'plane', 'shirt', 'gamepad-2', 'dumbbell', 'coffee', 'fuel', 'pill', 'wifi', 'smartphone', 'piggy-bank', 'credit-card',
];

/** Aparência das categorias que a importação de planilha pode precisar criar. */
export const IMPORT_CATEGORY_STYLE: Record<string, { color: string; icon: string }> = {
  'Fatura de cartão': { color: '#9333ea', icon: 'credit-card' },
};

/** Conta arquivada que recebe o histórico importado sem alterar os saldos reais. */
export const HISTORY_ACCOUNT_NAME = 'Histórico (planilha)';
/** Conta criada sozinha quando a família não cadastrou nenhuma. */
export const HOUSE_ACCOUNT_NAME = 'Casa';
