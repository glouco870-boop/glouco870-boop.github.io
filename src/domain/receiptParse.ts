/**
 * Interpreta o texto lido (OCR) de cupons fiscais, contas de consumo e boletos brasileiros.
 * Tudo acontece no aparelho — nenhum serviço externo. É heurístico: a pessoa sempre confere antes de salvar.
 */

export type DocumentType = 'cupom_fiscal' | 'nota_fiscal' | 'conta_consumo' | 'boleto' | 'fatura_cartao' | 'comprovante_pagamento' | 'outro';
export type PaymentMethod = 'Pix' | 'Cartão de débito' | 'Cartão de crédito' | 'Boleto' | 'Dinheiro';

export interface ReceiptScan {
  readable: boolean;
  document_type: DocumentType;
  merchant: string | null;
  /** Data da compra/emissão (YYYY-MM-DD). */
  date: string | null;
  /** Vencimento, para contas e boletos (YYYY-MM-DD). */
  due_date: string | null;
  /** Em reais. */
  total: number | null;
  payment_method: PaymentMethod | null;
  suggested_category: string | null;
  short_description: string | null;
  items: { description: string; total: number }[];
  warnings: string[];
}

/** Maiúsculas e sem acentos, para comparar palavras-chave. */
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

// "1.234,56" · "1234,56" · "R$ 46,40" · OCR às vezes troca a vírgula por ponto: "46.40"
const MONEY_RE = /(?:R\$\s*)?(\d{1,3}(?:\.\d{3})+,\d{2}|\d+\s?,\s?\d{2}|\d+\.\d{2})(?!\d)/g;

export function parseMoneyBR(s: string): number | null {
  const clean = s.replace(/\s/g, '');
  let v: number;
  if (clean.includes(',')) v = Number(clean.replace(/\./g, '').replace(',', '.'));
  else v = Number(clean);
  return Number.isFinite(v) && v > 0 && v < 1_000_000 ? Math.round(v * 100) / 100 : null;
}

const moneysIn = (line: string) => [...line.matchAll(MONEY_RE)].map((m) => parseMoneyBR(m[1])).filter((v): v is number => v != null);

/** Linhas onde aparece "total" mas que não são o total da compra. */
const NOT_TOTAL = /SUBTOTAL|SUB TOTAL|TOTAL DE ITENS|QTD|QUANTIDADE|ITENS|TRIBUTO|IMPOSTO|LEI 12|APROX|DESCONTO|ACRESCIMO|TROCO|PESO/;

const TOTAL_PATTERNS: RegExp[] = [
  /VALOR\s*A\s*PAGAR/,
  /TOTAL\s*A\s*PAGAR/,
  /VALOR\s*(DO\s*)?DOCUMENTO/,
  /VALOR\s*COBRADO/,
  /VALOR\s*TOTAL/,
  /TOTAL\s*(GERAL|DA\s*FATURA|R\$)/,
  /\bTOTAL\b/,
];

function findTotal(lines: string[]): { value: number; sure: boolean } | null {
  const up = lines.map(norm);
  for (const re of TOTAL_PATTERNS) {
    for (let i = 0; i < up.length; i++) {
      if (!re.test(up[i]) || NOT_TOTAL.test(up[i])) continue;
      const here = moneysIn(lines[i]);
      if (here.length) return { value: here[here.length - 1], sure: true };
      const next = lines[i + 1] ? moneysIn(lines[i + 1]) : [];
      if (next.length) return { value: next[next.length - 1], sure: true };
    }
  }
  // Sem a palavra "total": o maior valor, ignorando troco e valor entregue em dinheiro.
  const candidates = lines.filter((l) => !/TROCO|DINHEIRO|RECEBIDO|CNPJ|CPF|CHAVE|PROTOCOLO/.test(norm(l))).flatMap(moneysIn);
  return candidates.length ? { value: Math.max(...candidates), sure: false } : null;
}

const DATE_RE = /(\d{2})\s?[/.-]\s?(\d{2})\s?[/.-]\s?(\d{4}|\d{2})(?!\d)/g;

function toISODate(d: string, m: string, y: string): string | null {
  const year = y.length === 2 ? 2000 + Number(y) : Number(y);
  const month = Number(m);
  const day = Number(d);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const check = new Date(`${iso}T12:00:00`);
  return check.getDate() === day ? iso : null;
}

const datesIn = (line: string) => [...line.matchAll(DATE_RE)].map((m) => toISODate(m[1], m[2], m[3])).filter((v): v is string => v != null);

function findDates(lines: string[]): { date: string | null; due: string | null } {
  const up = lines.map(norm);
  let due: string | null = null;
  let emission: string | null = null;
  let first: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const ds = datesIn(lines[i]).concat(/VENC|EMISS|DATA/.test(up[i]) && lines[i + 1] ? datesIn(lines[i + 1]) : []);
    if (!ds.length) continue;
    if (!due && /VENC/.test(up[i])) due = ds[0];
    else if (!emission && /EMISS|DATA\s*(DA\s*)?(COMPRA|EMISSAO)|DATA/.test(up[i])) emission = ds[0];
    if (!first && !/VENC|VALIDADE|NASC/.test(up[i])) first = ds[0];
  }
  return { date: emission ?? first, due };
}

const MERCHANT_SKIP = /CNPJ|CPF|\bIE\b|INSC|RUA|\bAV\b|AVENIDA|ENDERECO|CEP|FONE|TEL|DOCUMENTO AUXILIAR|NFC|CUPOM|EXTRATO|SAT|DANFE|NOTA FISCAL|CONSUMIDOR|^\W*$/;

function findMerchant(lines: string[]): string | null {
  for (const raw of lines.slice(0, 6)) {
    const l = raw.trim();
    const letters = (l.match(/[A-Za-zÀ-ú]/g) ?? []).length;
    if (l.length < 4 || letters < Math.max(4, l.length * 0.6) || MERCHANT_SKIP.test(norm(l))) continue;
    return titleCase(l.replace(/\s{2,}/g, ' ').replace(/[^\p{L}\p{N}&.\- ]/gu, '').trim()).slice(0, 60);
  }
  return null;
}

const titleCase = (s: string) =>
  s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, sp: string, c: string) => sp + c.toUpperCase()).replace(/\b(De|Da|Do|Dos|Das|E)\b/g, (w) => w.toLowerCase()).replace(/\b(Ltda|Me|Eireli|S\.?a)\b\.?/gi, (w) => w.toUpperCase());

interface Kind {
  test: RegExp;
  type: DocumentType;
  category: string;
  description: string;
}

/** Contas da casa reconhecidas pelo nome da empresa ou por palavras típicas. */
const BILLS: Kind[] = [
  { test: /ENERGIA|ELETRIC|KWH|\bENEL\b|CEMIG|COPEL|\bLIGHT\b|CPFL|EQUATORIAL|NEOENERGIA|COELBA|CELESC|ELEKTRO|ENERGISA|RGE\b/, type: 'conta_consumo', category: 'Contas domésticas', description: 'Conta de luz' },
  { test: /SANEAMENTO|SABESP|COPASA|CEDAE|EMBASA|SANEPAR|COMPESA|CAGECE|CORSAN|ESGOTO|AGUAS DE|CONSUMO DE AGUA/, type: 'conta_consumo', category: 'Contas domésticas', description: 'Conta de água' },
  { test: /\bCOMGAS\b|NATURGY|GAS CANALIZADO|\bGAS NATURAL\b/, type: 'conta_consumo', category: 'Contas domésticas', description: 'Conta de gás' },
  { test: /INTERNET|BANDA LARGA|FIBRA|TELEFONIA|\bVIVO\b|\bCLARO\b|\bTIM\b|\bOI\b|NET SERVICOS|SKY\b/, type: 'conta_consumo', category: 'Contas domésticas', description: 'Internet / telefone' },
  { test: /CONDOMINIO/, type: 'boleto', category: 'Moradia', description: 'Condomínio' },
  { test: /ALUGUEL|LOCACAO|IMOBILIARIA/, type: 'boleto', category: 'Moradia', description: 'Aluguel' },
];

const SHOPS: { test: RegExp; category: string; label: string }[] = [
  { test: /SUPERMERC|MERCADO|ATACAD|ASSAI|CARREFOUR|HORTIFRUT|SACOLAO|PADARIA|PANIFIC|ACOUGUE|EMPORIO|RESTAURANTE|LANCHONETE|PIZZARIA|IFOOD/, category: 'Alimentação', label: 'Mercado' },
  { test: /POSTO|COMBUST|GASOLINA|ETANOL|DIESEL|SHELL|IPIRANGA|PETROBRAS/, category: 'Transporte', label: 'Combustível' },
  { test: /FARMACIA|DROGARIA|DROGASIL|RAIA|PACHECO|PAGUE MENOS/, category: 'Saúde', label: 'Farmácia' },
];

function paymentIn(up: string): PaymentMethod | null {
  if (/\bPIX\b/.test(up)) return 'Pix';
  if (/CARTAO\s*(DE\s*)?CREDITO|\bCREDITO\b/.test(up)) return 'Cartão de crédito';
  if (/CARTAO\s*(DE\s*)?DEBITO|\bDEBITO\b/.test(up)) return 'Cartão de débito';
  if (/DINHEIRO/.test(up)) return 'Dinheiro';
  return null;
}

/** Converte o texto da nota nos campos do lançamento. `categories` são os nomes de categoria de despesa da família. */
export function parseReceiptText(text: string, categories: string[]): ReceiptScan {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const up = norm(lines.join('\n'));
  const warnings: string[] = [];
  const pick = (name: string) => categories.find((c) => norm(c) === norm(name)) ?? null;

  const total = findTotal(lines);
  const { date, due } = findDates(lines);
  const merchant = findMerchant(lines);
  const bill = BILLS.find((b) => b.test.test(up));
  const shop = SHOPS.find((s) => s.test.test(up));

  let document_type: DocumentType = 'outro';
  if (/FATURA/.test(up) && /CARTAO|LIMITE|MASTERCARD|VISA|ELO\b/.test(up)) document_type = 'fatura_cartao';
  else if (bill) document_type = bill.type;
  else if (/LINHA DIGITAVEL|BENEFICIARIO|PAGADOR|BOLETO/.test(up)) document_type = 'boleto';
  else if (/NFC-?E|CUPOM FISCAL|EXTRATO.*SAT|DOCUMENTO AUXILIAR/.test(up)) document_type = 'cupom_fiscal';
  else if (/DANFE|NOTA FISCAL/.test(up)) document_type = 'nota_fiscal';
  else if (/COMPROVANTE/.test(up)) document_type = 'comprovante_pagamento';

  const category = document_type === 'fatura_cartao' ? pick('Fatura de cartão') : bill ? pick(bill.category) : shop ? pick(shop.category) : null;
  const label = document_type === 'fatura_cartao' ? 'Fatura do cartão' : bill?.description ?? shop?.label ?? null;
  const short_description = [label, merchant].filter(Boolean).join(' — ').slice(0, 60) || null;

  if (!total) warnings.push('Não encontrei o valor total. Digite o valor ao salvar.');
  else if (!total.sure) warnings.push('Não achei a palavra “total”; usei o maior valor da nota. Confira.');
  if (!date) warnings.push('Não encontrei a data; vou usar a de hoje.');
  if (lines.length < 3) warnings.push('Pouco texto legível. Tente uma foto mais próxima, reta e com boa luz.');

  return {
    readable: total != null || date != null,
    document_type,
    merchant,
    date,
    due_date: due && due !== date ? due : null,
    total: total?.value ?? null,
    payment_method: document_type === 'boleto' ? 'Boleto' : paymentIn(up),
    suggested_category: category,
    short_description,
    items: [],
    warnings,
  };
}
