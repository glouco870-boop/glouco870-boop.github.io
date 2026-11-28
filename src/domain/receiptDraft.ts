import type { ReceiptScan } from './receiptParse';
import { addDaysISO, formatDate } from './dates';
import { formatMoney } from './money';
import type { Category, ISODate, Transaction } from './types';
import type { TxDraft } from './validation';

export type { ReceiptScan };

const toCents = (reais: number) => Math.round(reais * 100);

/** Data a usar no lançamento: a lida na nota, se plausível; senão, hoje. */
export function scanDate(scan: ReceiptScan, today: ISODate): ISODate {
  if (!scan.date) return today;
  // Datas muito no futuro costumam ser leitura errada (dia/mês trocados).
  if (scan.date > addDaysISO(today, 45)) return today;
  return scan.date;
}

/** Converte a leitura em valores iniciais do formulário de despesa (a pessoa revisa antes de salvar). */
export function scanToDraftDefaults(scan: ReceiptScan, categories: Category[], today: ISODate): Partial<TxDraft> {
  const category = scan.suggested_category ? categories.find((c) => c.kind === 'expense' && c.name === scan.suggested_category) : undefined;
  const description = (scan.short_description || scan.merchant || 'Compra').slice(0, 120);
  const lines: string[] = [];
  if (scan.merchant) lines.push(`Lido da nota: ${scan.merchant}`);
  if (scan.due_date) lines.push(`Vencimento: ${formatDate(scan.due_date)}`);
  if (scan.items.length) lines.push(`Itens: ${scan.items.map((i) => `${i.description} ${formatMoney(toCents(i.total))}`).join('; ')}`);
  let notes = lines.join('\n');
  if (notes.length > 500) notes = `${notes.slice(0, 497)}...`;

  return {
    description,
    ...(scan.total ? { amount_cents: toCents(scan.total) } : {}),
    date: scanDate(scan, today),
    ...(category ? { category_id: category.id } : {}),
    ...(scan.payment_method ? { payment_method: scan.payment_method } : scan.document_type === 'boleto' ? { payment_method: 'Boleto' } : {}),
    expense_type: scan.document_type === 'conta_consumo' ? 'fixed' : 'variable',
    notes: notes || null,
  };
}

/** Despesas já lançadas com o mesmo valor em até 3 dias da data da nota — provável duplicidade. */
export function possibleDuplicates(scan: ReceiptScan, transactions: Transaction[], today: ISODate): Transaction[] {
  if (!scan.total) return [];
  const cents = toCents(scan.total);
  const date = scanDate(scan, today);
  const from = addDaysISO(date, -3);
  const to = addDaysISO(date, 3);
  return transactions.filter((t) => t.kind === 'expense' && !t.is_demo && t.amount_cents === cents && t.date >= from && t.date <= to).slice(0, 3);
}

export const DOCUMENT_TYPE_LABEL: Record<ReceiptScan['document_type'], string> = {
  cupom_fiscal: 'Cupom fiscal',
  nota_fiscal: 'Nota fiscal',
  conta_consumo: 'Conta de consumo',
  boleto: 'Boleto',
  fatura_cartao: 'Fatura de cartão',
  comprovante_pagamento: 'Comprovante de pagamento',
  outro: 'Documento',
};
