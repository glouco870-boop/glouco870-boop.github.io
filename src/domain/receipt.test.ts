import { describe, expect, it } from 'vitest';
import { parseMoneyBR, parseReceiptText, type ReceiptScan } from './receiptParse';
import { possibleDuplicates, scanDate, scanToDraftDefaults } from './receiptDraft';
import type { Category, Transaction } from './types';

const CATS = ['Moradia', 'Alimentação', 'Transporte', 'Saúde', 'Contas domésticas', 'Compras', 'Outros', 'Fatura de cartão'];
const cats: Category[] = CATS.map((name, i) => ({ id: `c${i}`, household_id: 'h', name, kind: 'expense', color: '#000', icon: 'tag', is_default: true, created_at: '' }));

// Textos como o OCR costuma devolver (com ruído).
const CUPOM = `SUPERMERCADO BOM PRECO LTDA
CNPJ: 12.345.678/0001-90 IE: 123456
RUA DAS FLORES, 100 - CENTRO
DOCUMENTO AUXILIAR DA NOTA FISCAL DE CONSUMIDOR ELETRONICA
001 ARROZ TIPO 1 5KG 1 UN X 27,90 27,90
002 CAFE 500G 1 UN X 18,50 18,50
QTD. TOTAL DE ITENS 2
VALOR TOTAL R$ 46,40
CARTAO DE DEBITO 46,40
Valor aprox. tributos R$ 8,12 (Lei 12.741)
EMISSAO: 20/11/2026 14:32:10`;

const LUZ = `ENEL DISTRIBUICAO SAO PAULO
CONTA DE ENERGIA ELETRICA
CONSUMO KWH 210
DATA DE EMISSAO 05/11/2026
VENCIMENTO
18/11/2026
TOTAL A PAGAR R$ 192,74`;

describe('leitura de notas no aparelho', () => {
  it('entende valores no formato brasileiro', () => {
    expect(parseMoneyBR('1.234,56')).toBe(1234.56);
    expect(parseMoneyBR('46,40')).toBe(46.4);
    expect(parseMoneyBR('46.40')).toBe(46.4);
    expect(parseMoneyBR('0,00')).toBeNull();
  });

  it('lê um cupom fiscal de mercado', () => {
    const s = parseReceiptText(CUPOM, CATS);
    expect(s).toMatchObject({
      document_type: 'cupom_fiscal',
      merchant: 'Supermercado Bom Preco LTDA',
      total: 46.4,
      date: '2026-11-20',
      payment_method: 'Cartão de débito',
      suggested_category: 'Alimentação',
      readable: true,
    });
    expect(s.short_description).toBe('Mercado — Supermercado Bom Preco LTDA');
    expect(s.warnings).toEqual([]);
  });

  it('lê uma conta de luz: emissão, vencimento e total', () => {
    const s = parseReceiptText(LUZ, CATS);
    expect(s).toMatchObject({ document_type: 'conta_consumo', total: 192.74, date: '2026-11-05', due_date: '2026-11-18', suggested_category: 'Contas domésticas' });
    expect(s.short_description).toMatch(/^Conta de luz/);
  });

  it('não confunde subtotal, tributos e troco com o total', () => {
    const s = parseReceiptText('PADARIA PAO QUENTE\nSUBTOTAL 30,00\nDESCONTO 2,00\nTOTAL 28,00\nDINHEIRO 50,00\nTROCO 22,00\n01/11/2026', CATS);
    expect(s.total).toBe(28);
  });

  it('sem a palavra total: usa o maior valor e avisa', () => {
    const s = parseReceiptText('POSTO SHELL\nGASOLINA 12,5 L 78,90\n03/11/26', CATS);
    expect(s.total).toBe(78.9);
    expect(s.date).toBe('2026-11-03');
    expect(s.suggested_category).toBe('Transporte');
    expect(s.warnings[0]).toMatch(/maior valor/);
  });

  it('reconhece fatura de cartão', () => {
    const s = parseReceiptText('NUBANK\nFATURA DO CARTAO\nLIMITE DISPONIVEL 3.000,00\nTOTAL DA FATURA R$ 947,57\nVENCIMENTO 10/12/2026', CATS);
    expect(s).toMatchObject({ document_type: 'fatura_cartao', total: 947.57, suggested_category: 'Fatura de cartão' });
  });

  it('texto ilegível não inventa nada', () => {
    const s = parseReceiptText('~~ ## ..', CATS);
    expect(s).toMatchObject({ readable: false, total: null, date: null, merchant: null });
    expect(s.warnings.length).toBeGreaterThan(0);
  });
});

const base: ReceiptScan = {
  readable: true, document_type: 'cupom_fiscal', merchant: 'Supermercado Bom Preço', date: '2026-11-20', due_date: null, total: 187.45,
  payment_method: 'Cartão de débito', suggested_category: 'Alimentação', short_description: 'Mercado — Bom Preço', items: [], warnings: [],
};

describe('do resultado para o formulário', () => {
  it('preenche a despesa', () => {
    expect(scanToDraftDefaults(base, cats, '2026-11-26')).toMatchObject({ description: 'Mercado — Bom Preço', amount_cents: 18745, date: '2026-11-20', category_id: 'c1', payment_method: 'Cartão de débito', expense_type: 'variable' });
    expect(scanToDraftDefaults({ ...base, document_type: 'conta_consumo' }, cats, '2026-11-26').expense_type).toBe('fixed');
  });

  it('usa hoje quando a data falta ou parece errada', () => {
    expect(scanDate({ ...base, date: null }, '2026-11-26')).toBe('2026-11-26');
    expect(scanDate({ ...base, date: '2027-11-20' }, '2026-11-26')).toBe('2026-11-26');
  });

  it('avisa de possível duplicidade', () => {
    const tx = (date: string, amount_cents: number) => ({ id: date, kind: 'expense', date, amount_cents, description: 'x', is_demo: false }) as Transaction;
    expect(possibleDuplicates(base, [tx('2026-11-22', 18745), tx('2026-11-28', 18745)], '2026-11-26').map((d) => d.date)).toEqual(['2026-11-22']);
  });
});
