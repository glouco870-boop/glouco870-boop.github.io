import { addMonthsISO, addWeeksISO, addYearsISO } from './dates';
import type { ISODate, Recurrence, Transaction } from './types';

/** N-ésima data da série a partir da data base (calcula sempre a partir da base, sem "deriva" no dia 31). */
export function nthOccurrence(base: ISODate, recurrence: Recurrence, n: number): ISODate {
  switch (recurrence) {
    case 'weekly':
      return addWeeksISO(base, n);
    case 'monthly':
      return addMonthsISO(base, n);
    case 'yearly':
      return addYearsISO(base, n);
    default:
      return base;
  }
}

/** Datas da série (incluindo a própria data do modelo) dentro de [from, to]. */
export function occurrencesBetween(template: Transaction, from: ISODate, to: ISODate): ISODate[] {
  if (template.recurrence === 'none') return template.date >= from && template.date <= to ? [template.date] : [];
  const end = template.recurrence_end && template.recurrence_end < to ? template.recurrence_end : to;
  const out: ISODate[] = [];
  for (let n = 0; n < 2000; n++) {
    const d = nthOccurrence(template.date, template.recurrence, n);
    if (d > end) break;
    if (d >= from) out.push(d);
  }
  return out;
}

export interface VirtualOccurrence {
  /** Identificador estável da ocorrência prevista. */
  key: string;
  template: Transaction;
  date: ISODate;
}

/** Os modelos são os lançamentos recorrentes originais (não ocorrências já lançadas). */
export const recurringTemplates = (txs: Transaction[]) =>
  txs.filter((t) => t.recurrence !== 'none' && !t.recurrence_parent_id && (t.kind === 'income' || t.kind === 'expense'));

/**
 * Ocorrências previstas (ainda não lançadas) no período.
 * A data do próprio modelo já é um lançamento real e nunca aparece como prevista.
 * Nada é gravado: o usuário decide quando lançar cada ocorrência.
 */
export function pendingOccurrences(txs: Transaction[], from: ISODate, to: ISODate): VirtualOccurrence[] {
  const materialized = new Set<string>();
  for (const t of txs) {
    if (t.recurrence_parent_id && t.occurrence_date) materialized.add(`${t.recurrence_parent_id}|${t.occurrence_date}`);
  }
  const out: VirtualOccurrence[] = [];
  for (const tpl of recurringTemplates(txs)) {
    for (const d of occurrencesBetween(tpl, from, to)) {
      if (d === tpl.date) continue;
      const key = `${tpl.id}|${d}`;
      if (!materialized.has(key)) out.push({ key, template: tpl, date: d });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Próxima data prevista de um modelo a partir de hoje (ou null se a série terminou). */
export function nextOccurrence(template: Transaction, fromDate: ISODate): ISODate | null {
  if (template.recurrence === 'none') return null;
  for (let n = 0; n < 2000; n++) {
    const d = nthOccurrence(template.date, template.recurrence, n);
    if (template.recurrence_end && d > template.recurrence_end) return null;
    if (d >= fromDate) return d;
  }
  return null;
}
