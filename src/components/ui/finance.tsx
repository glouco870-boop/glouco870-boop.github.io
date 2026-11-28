import {
  Baby, Briefcase, Car, Coffee, Dog, Dumbbell, Fuel, Gamepad2, Gift, GraduationCap, HeartPulse, Home, Laptop, PartyPopper, Pill, PiggyBank, Plane, Repeat,
  Shirt, ShoppingBag, Smartphone, Sparkles, Tag, Utensils, Wifi, Zap, CreditCard, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, type LucideIcon,
} from 'lucide-react';
import { formatMoney } from '@/domain/money';
import type { Category, TxKind } from '@/domain/types';
import { cn } from './index';

const ICONS: Record<string, LucideIcon> = {
  tag: Tag, home: Home, utensils: Utensils, car: Car, 'heart-pulse': HeartPulse, 'graduation-cap': GraduationCap, 'party-popper': PartyPopper,
  repeat: Repeat, 'shopping-bag': ShoppingBag, zap: Zap, briefcase: Briefcase, sparkles: Sparkles, laptop: Laptop, gift: Gift, baby: Baby,
  dog: Dog, plane: Plane, shirt: Shirt, 'gamepad-2': Gamepad2, dumbbell: Dumbbell, coffee: Coffee, fuel: Fuel, pill: Pill, wifi: Wifi,
  smartphone: Smartphone, 'piggy-bank': PiggyBank, 'credit-card': CreditCard,
};

export const iconFor = (name: string): LucideIcon => ICONS[name] ?? Tag;

export function CategoryIcon({ category, kind, size = 'md' }: { category?: Category | null; kind?: TxKind; size?: 'sm' | 'md' }) {
  let Icon: LucideIcon = Tag;
  let color = '#a8a29e';
  if (category) {
    Icon = iconFor(category.icon);
    color = category.color;
  } else if (kind === 'transfer') {
    Icon = ArrowLeftRight;
    color = '#57534e';
  } else if (kind === 'reserve_deposit') {
    Icon = ArrowUpRight;
    color = '#5b21b6';
  } else if (kind === 'reserve_withdrawal') {
    Icon = ArrowDownLeft;
    color = '#5b21b6';
  }
  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center rounded-lg', size === 'sm' ? 'size-7' : 'size-9')}
      style={{ backgroundColor: `${color}14`, color }}
    >
      <Icon className={size === 'sm' ? 'size-3.5' : 'size-4'} strokeWidth={2} />
    </span>
  );
}

/** Valor monetário com cor opcional por sinal. */
export function Money({ cents, signed, tone, className }: { cents: number; signed?: boolean; tone?: 'auto' | 'pos' | 'neg' | 'none'; className?: string }) {
  const t = tone ?? (signed ? 'auto' : 'none');
  const color = t === 'pos' || (t === 'auto' && cents > 0) ? 'text-pos' : t === 'neg' || (t === 'auto' && cents < 0) ? 'text-neg' : '';
  const prefix = signed ? (cents > 0 ? '+ ' : cents < 0 ? '− ' : '') : cents < 0 ? '− ' : '';
  return <span className={cn('num', color, className)}>{prefix}{formatMoney(Math.abs(cents))}</span>;
}

/** Indicador de variação contra o período anterior. */
export function Delta({ value, inverse, label = 'vs. mês anterior' }: { value: number | null; inverse?: boolean; label?: string }) {
  if (value === null) return <span className="text-xs text-faint">sem base de comparação</span>;
  const good = inverse ? value <= 0 : value >= 0;
  const arrow = value > 0 ? '↑' : value < 0 ? '↓' : '→';
  return (
    <span className="text-xs text-muted">
      <span className={cn('font-medium num', value === 0 ? 'text-muted' : good ? 'text-pos' : 'text-neg')}>
        {arrow} {Math.abs(value).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%
      </span>{' '}
      {label}
    </span>
  );
}
