import type { Cents, ExpenseType, ISODate, Transaction } from './types';

/**
 * Importação da planilha mensal de despesas da casa (formato "PLANILHA DESPESAS - MÊS X").
 *
 * Layout esperado (pode haver vários blocos lado a lado e um embaixo do outro, em qualquer aba):
 *
 *   | PLANILHA DESPESAS - MÊS AGOSTO |          | Pgto Realizado |
 *   | DESPESAS                       | VALOR    | VALOR          |
 *   | TOTAL                          | 7.636,10 | 7.636,10       |
 *   | ALUGUEL                        | 1.611,77 | 1.611,77       |
 *   | ...                            |          |                |
 *
 * O título fica na coluna dos nomes; o valor na coluna seguinte e o "pago" na outra.
 * As funções aqui são puras: recebem uma grade de células e devolvem dados prontos para revisão.
 */

export type GridCell = string | number | null;
export type Grid = GridCell[][];

export interface SheetItem {
  label: string;
  cents: Cents;
}

export interface SheetMonth {
  /** 1–12 */
  month: number;
  title: string;
  items: SheetItem[];
  /** Valor da linha TOTAL da planilha (para conferência), se houver. */
  sheetTotalCents: Cents | null;
}

const MONTHS = ['JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];

/** Maiúsculas, sem acentos e sem espaços sobrando. */
export const normalizeLabel = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

const TITLE_RE = /PLANILHA.*MES\s*([A-Z]+)/;

const text = (c: GridCell | undefined) => (typeof c === 'string' ? c.trim() : typeof c === 'number' ? String(c) : '');
const num = (c: GridCell | undefined): number | null => {
  if (typeof c === 'number' && Number.isFinite(c)) return c;
  if (typeof c === 'string' && /^-?\d+([.,]\d+)?$/.test(c.trim())) return Number(c.trim().replace(',', '.'));
  return null;
};
const toCents = (v: number) => Math.round(v * 100);

function titleMonth(cell: GridCell | undefined): number | null {
  if (typeof cell !== 'string') return null;
  const m = TITLE_RE.exec(normalizeLabel(cell));
  if (!m) return null;
  const idx = MONTHS.indexOf(m[1]);
  return idx >= 0 ? idx + 1 : null;
}

/** Encontra todos os blocos mensais da grade. Linhas com valor zero ou vazio são ignoradas. */
export function parseExpenseSheet(grid: Grid): SheetMonth[] {
  const months: SheetMonth[] = [];
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r] ?? [];
    for (let c = 0; c < row.length; c++) {
      const month = titleMonth(row[c]);
      if (!month) continue;
      const block: SheetMonth = { month, title: text(row[c]), items: [], sheetTotalCents: null };
      let started = false;
      for (let rr = r + 1; rr < Math.min(grid.length, r + 60); rr++) {
        const cells = grid[rr] ?? [];
        const raw = text(cells[c]);
        if (titleMonth(cells[c])) break;
        if (!raw) {
          if (started) break;
          continue;
        }
        started = true;
        const label = normalizeLabel(raw);
        const value = num(cells[c + 1]);
        if (label === 'DESPESAS' || label === 'DESPESA') continue;
        if (label === 'TOTAL') {
          block.sheetTotalCents = value == null ? null : toCents(value);
          continue;
        }
        if (value == null || value <= 0) continue;
        block.items.push({ label: raw, cents: toCents(value) });
      }
      months.push(block);
    }
  }
  return months;
}

export interface LabelMapping {
  description: string;
  categoryName: string;
  expenseType: ExpenseType;
}

/** Categoria criada pela importação para as faturas de cartão. */
export const CARD_BILL_CATEGORY = 'Fatura de cartão';

/** Traduz o nome da linha da planilha em descrição, categoria e tipo de despesa. */
export function mapLabel(raw: string): LabelMapping {
  const l = normalizeLabel(raw);
  const fixed = (description: string, categoryName: string): LabelMapping => ({ description, categoryName, expenseType: 'fixed' });
  const variable = (description: string, categoryName: string): LabelMapping => ({ description, categoryName, expenseType: 'variable' });

  if (l.includes('ALUGUEL')) return fixed('Aluguel', 'Moradia');
  if (l.includes('CONDOMINIO')) return fixed('Condomínio', 'Moradia');
  if (l === 'LUZ' || l.includes('ENERGIA')) return fixed('Luz', 'Contas domésticas');
  if (l === 'AGUA' || l.includes('SANEAMENTO')) return fixed('Água', 'Contas domésticas');
  if (l.includes('INTERNET')) return fixed('Internet', 'Contas domésticas');
  if (l === 'GAS') return fixed('Gás', 'Contas domésticas');
  if (l.includes('COMBUSTIVEL') || l.includes('GASOLINA')) return variable('Combustível', 'Transporte');
  if (l.includes('NUBANK')) return variable('Fatura Nubank', CARD_BILL_CATEGORY);
  if (l.includes('SANTANDER')) return variable('Fatura Santander', CARD_BILL_CATEGORY);
  if (l.includes('COMPRAS') || l.includes('MERCADO')) return variable('Compras', 'Compras');
  if (/^D[IE]SPESAS GERAIS$/.test(l)) return variable('Despesas gerais', 'Outros');
  const pretty = raw.trim().toLowerCase().replace(/(^|\s)\S/g, (s) => s.toUpperCase());
  return variable(pretty, 'Outros');
}

export interface ImportRow {
  key: string;
  month: number;
  date: ISODate;
  label: string;
  description: string;
  categoryName: string;
  expenseType: ExpenseType;
  amount_cents: Cents;
  /** Já existe um lançamento igual (mesma data, descrição e valor). */
  duplicate: boolean;
}

export const dedupeKey = (date: ISODate, description: string, amount: Cents) => `${date}|${description.trim().toLowerCase()}|${amount}`;

/** Monta as linhas a importar para um ano, marcando as que já existem no livro-caixa. */
export function buildImportRows(months: SheetMonth[], year: number, existing: Pick<Transaction, 'kind' | 'date' | 'description' | 'amount_cents' | 'is_demo'>[]): ImportRow[] {
  const existingKeys = new Set(existing.filter((t) => t.kind === 'expense' && !t.is_demo).map((t) => dedupeKey(t.date, t.description, t.amount_cents)));
  const seen = new Set<string>();
  const rows: ImportRow[] = [];
  for (const m of months) {
    const date = `${year}-${String(m.month).padStart(2, '0')}-01`;
    for (const item of m.items) {
      const map = mapLabel(item.label);
      const key = dedupeKey(date, map.description, item.cents);
      rows.push({
        key: `${key}#${rows.length}`,
        month: m.month,
        date,
        label: item.label,
        ...map,
        amount_cents: item.cents,
        duplicate: existingKeys.has(key) || seen.has(key),
      });
      seen.add(key);
    }
  }
  return rows;
}

/** Soma dos itens lidos de um mês comparada à linha TOTAL da planilha. */
export function monthCheck(m: SheetMonth) {
  const parsed = m.items.reduce((a, i) => a + i.cents, 0);
  return { parsed, sheet: m.sheetTotalCents, matches: m.sheetTotalCents == null || m.sheetTotalCents === parsed };
}
