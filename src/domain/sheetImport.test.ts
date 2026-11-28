import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { buildImportRows, mapLabel, monthCheck, parseExpenseSheet, type Grid } from './sheetImport';
import { readXlsxGrids } from '@/lib/xlsxGrid';

// Dois blocos lado a lado, com linha TOTAL e fórmulas já resolvidas, no formato da planilha (valores fictícios).
const grid: Grid = [
  [],
  ['PLANILHA DESPESAS - MÊS JUNHO', null, 'Pgto Realizado', null, 'PLANILHA DESPESAS - MÊS AGOSTO', null, 'Pgto Realizado'],
  ['DESPESAS', 'VALOR', 'VALOR', null, 'DESPESAS', 'VALOR', 'VALOR'],
  ['TOTAL', 2048.75, 2048.75, null, 'TOTAL', 2300.5, 2300.5],
  ['ALUGUEL', 1500.1000000000001, 1500.1, null, 'ALUGUEL', 1600, 1600],
  ['CONDOMINIO ', 450.25, 450.25, null, 'C NUBANK', 700.5, 700.5],
  ['LUZ', 0, null, null, null, null, null],
  ['AGUA', 98.4, 98.4],
  ['DISPESAS GERAIS', 0, null],
  [],
  ['PLANILHA DESPESAS - MÊS DEZEMBRO', null, 'Pgto Realizado'],
  ['DESPESAS', 'VALOR', 'VALOR'],
  ['TOTAL', 0, 0],
  ['ALUGUEL', 0, 0],
];

describe('importação de planilha', () => {
  it('lê os blocos mensais, ignora zeros e confere o TOTAL', () => {
    const months = parseExpenseSheet(grid);
    expect(months.map((m) => m.month)).toEqual([6, 8, 12]);
    expect(months[0].items.map((i) => [i.label, i.cents])).toEqual([['ALUGUEL', 150010], ['CONDOMINIO', 45025], ['AGUA', 9840]]);
    expect(monthCheck(months[0])).toEqual({ parsed: 204875, sheet: 204875, matches: true });
    expect(months[1].items).toHaveLength(2);
    expect(months[2].items).toHaveLength(0);
  });

  it('mapeia nomes da planilha para categorias', () => {
    expect(mapLabel('CONDOMINIO ')).toEqual({ description: 'Condomínio', categoryName: 'Moradia', expenseType: 'fixed' });
    expect(mapLabel('C/C NUBANK').description).toBe('Fatura Nubank');
    expect(mapLabel('C SANTANDER').categoryName).toBe('Fatura de cartão');
    expect(mapLabel('COMBUSTIVEL').categoryName).toBe('Transporte');
    expect(mapLabel('DISPESAS GERAIS').categoryName).toBe('Outros');
    expect(mapLabel('PET SHOP')).toEqual({ description: 'Pet Shop', categoryName: 'Outros', expenseType: 'variable' });
  });

  it('marca como duplicado o que já foi importado', () => {
    const months = parseExpenseSheet(grid);
    const rows = buildImportRows(months, 2026, [{ kind: 'expense', date: '2026-06-01', description: 'Aluguel', amount_cents: 150010, is_demo: false }]);
    expect(rows[0]).toMatchObject({ date: '2026-06-01', description: 'Aluguel', duplicate: true });
    expect(rows.filter((r) => r.duplicate)).toHaveLength(1);
  });

  // Planilha de verdade (opcional, fica só no seu computador): SHEET_PATH="C:\...\planilha.xlsx" npm test
  const real = process.env.SHEET_PATH ?? '';
  it.skipIf(!real || !existsSync(real))('lê uma planilha real e confere cada mês com o TOTAL', async () => {
    const buf = readFileSync(real);
    const sheets = await readXlsxGrids(new File([buf], 'planilha.xlsx'));
    const filled = sheets.flatMap((s) => parseExpenseSheet(s.grid)).filter((m) => m.items.length);
    expect(filled.length).toBeGreaterThan(0);
    for (const m of filled) expect(monthCheck(m).matches).toBe(true);
  }, 30_000);
});
