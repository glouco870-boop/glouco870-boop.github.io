import { addDays, addMonths, addWeeks, addYears, format, parseISO, startOfMonth, endOfMonth, differenceInCalendarDays } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import type { ISODate } from './types';

export const toISO = (d: Date): ISODate => format(d, 'yyyy-MM-dd');
export const fromISO = (s: ISODate): Date => parseISO(s);
export const todayISO = (): ISODate => toISO(new Date());

/** Mês no formato `YYYY-MM`. */
export type MonthKey = string;
export const monthKey = (date: ISODate): MonthKey => date.slice(0, 7);
export const currentMonth = (): MonthKey => monthKey(todayISO());
export const monthStart = (m: MonthKey): ISODate => `${m}-01`;
export const monthEnd = (m: MonthKey): ISODate => toISO(endOfMonth(fromISO(monthStart(m))));
export const shiftMonth = (m: MonthKey, delta: number): MonthKey => monthKey(toISO(addMonths(fromISO(monthStart(m)), delta)));

/** Lista de meses (inclusive) entre duas chaves. */
export function monthRange(from: MonthKey, to: MonthKey): MonthKey[] {
  const out: MonthKey[] = [];
  let m = from;
  for (let i = 0; m <= to && i < 600; i++) {
    out.push(m);
    m = shiftMonth(m, 1);
  }
  return out;
}

export const lastMonths = (n: number, end: MonthKey = currentMonth()): MonthKey[] => monthRange(shiftMonth(end, -(n - 1)), end);

export const inRange = (d: ISODate, from: ISODate, to: ISODate) => d >= from && d <= to;

export const daysBetween = (a: ISODate, b: ISODate) => differenceInCalendarDays(fromISO(b), fromISO(a));
export const addDaysISO = (d: ISODate, n: number) => toISO(addDays(fromISO(d), n));
export const addMonthsISO = (d: ISODate, n: number) => toISO(addMonths(fromISO(d), n));
export const addWeeksISO = (d: ISODate, n: number) => toISO(addWeeks(fromISO(d), n));
export const addYearsISO = (d: ISODate, n: number) => toISO(addYears(fromISO(d), n));

export const formatDate = (d: ISODate) => format(fromISO(d), 'dd/MM/yyyy');
export const formatDateShort = (d: ISODate) => format(fromISO(d), "dd 'de' MMM", { locale: ptBR });
export const formatMonth = (m: MonthKey) => {
  const s = format(fromISO(monthStart(m)), "MMMM 'de' yyyy", { locale: ptBR });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const formatMonthShort = (m: MonthKey) => {
  const s = format(fromISO(monthStart(m)), 'MMM/yy', { locale: ptBR });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const formatWeekday = (d: ISODate) => format(fromISO(d), 'EEEE', { locale: ptBR });

export { startOfMonth };
