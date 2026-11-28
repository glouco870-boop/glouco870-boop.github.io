import type { Cents, Currency } from './types';

const LOCALE: Record<Currency, string> = { BRL: 'pt-BR', USD: 'pt-BR', EUR: 'pt-BR' };
const formatters = new Map<string, Intl.NumberFormat>();

let activeCurrency: Currency = 'BRL';
export const setActiveCurrency = (c: Currency) => {
  activeCurrency = c;
};

function fmt(currency: Currency, compact = false) {
  const key = `${currency}-${compact}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE[currency], {
      style: 'currency',
      currency,
      ...(compact ? { notation: 'compact', maximumFractionDigits: 1 } : {}),
    });
    formatters.set(key, f);
  }
  return f;
}

/** Formata centavos como moeda (padrão: BRL → "R$ 1.234,56"). */
export const formatMoney = (cents: Cents, currency: Currency = activeCurrency) => fmt(currency).format(cents / 100);
export const formatMoneyCompact = (cents: Cents, currency: Currency = activeCurrency) => fmt(currency, true).format(cents / 100);
export const formatSigned = (cents: Cents) => (cents > 0 ? '+' : cents < 0 ? '−' : '') + formatMoney(Math.abs(cents));

/**
 * Converte texto digitado em centavos. Aceita "1.234,56", "1234,56", "1234.56", "R$ 10".
 * Retorna null se inválido.
 */
export function parseMoney(input: string): Cents | null {
  if (input == null) return null;
  let s = String(input).replace(/[R$\s€US]/g, '').trim();
  if (!s) return null;
  const negative = s.startsWith('-');
  s = s.replace(/^-/, '');
  if (!/^[\d.,]+$/.test(s)) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  let intPart: string;
  let decPart = '';
  const sep = Math.max(lastComma, lastDot);
  // Considera separador decimal o último , ou . seguido de 1–2 dígitos
  if (sep >= 0 && s.length - sep - 1 <= 2 && s.length - sep - 1 > 0) {
    intPart = s.slice(0, sep);
    decPart = s.slice(sep + 1);
  } else {
    intPart = s;
  }
  intPart = intPart.replace(/[.,]/g, '');
  if (!intPart) intPart = '0';
  if (!/^\d+$/.test(intPart) || !/^\d*$/.test(decPart)) return null;
  const cents = Number(intPart) * 100 + Number((decPart + '00').slice(0, 2));
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

/** Representação editável (ex.: 123456 → "1.234,56"). */
export const centsToInput = (cents: Cents) =>
  (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Divide um valor em N partes inteiras; o resto vai para a primeira parcela. */
export function splitCents(total: Cents, parts: number): Cents[] {
  const base = Math.floor(total / parts);
  const rest = total - base * parts;
  return Array.from({ length: parts }, (_, i) => base + (i === 0 ? rest : 0));
}

export const sum = (xs: Cents[]) => xs.reduce((a, b) => a + b, 0);
export const pct = (part: number, whole: number) => (whole === 0 ? 0 : (part / whole) * 100);
export const formatPct = (v: number, digits = 1) =>
  `${v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: digits })}%`;
