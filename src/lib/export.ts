import type { Report } from '@/domain/reports';
import { formatDate, formatMonth } from '@/domain/dates';
import { formatMoney } from '@/domain/money';
import { KIND_LABEL, type Account, type Category, type FinanceSnapshot, type Transaction } from '@/domain/types';

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const statusLabel = (t: Transaction) => (t.kind === 'income' ? (t.status === 'paid' ? 'Recebida' : 'A receber') : t.kind === 'expense' ? (t.status === 'paid' ? 'Paga' : 'Pendente') : '—');

function rowsFor(txs: Transaction[], accounts: Account[], categories: Category[]) {
  const acc = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? '';
  const cat = (id: string | null) => categories.find((c) => c.id === id)?.name ?? '';
  return txs.map((t) => ({
    data: formatDate(t.date),
    tipo: KIND_LABEL[t.kind],
    descricao: t.description,
    categoria: cat(t.category_id),
    conta: t.kind === 'transfer' ? `${acc(t.account_id)} → ${acc(t.to_account_id)}` : acc(t.account_id),
    pagamento: t.payment_method ?? '',
    status: statusLabel(t),
    valor: t.amount_cents / 100,
    observacoes: t.notes ?? '',
  }));
}

const periodLabel = (r: Report) => `${formatDate(r.filter.from)} a ${formatDate(r.filter.to)}`;

export async function exportReportPdf(r: Report, ctx: { familyName: string; accounts: Account[]; categories: Category[] }) {
  const [{ jsPDF }, atMod] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  // Interop CJS/ESM: a função pode estar em default ou default.default dependendo do empacotamento
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const m = atMod as any;
  const autoTable: typeof atMod.default = typeof m.default === 'function' ? m.default : typeof m.default?.default === 'function' ? m.default.default : m.autoTable;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(`Relatório financeiro — ${ctx.familyName}`, 40, 50);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(110);
  doc.text(`Período: ${periodLabel(r)} · gerado em ${new Date().toLocaleString('pt-BR')}`, 40, 68);
  doc.setTextColor(20);

  const t = r.totals;
  autoTable(doc, {
    startY: 88,
    theme: 'plain',
    styles: { fontSize: 10, cellPadding: 4 },
    head: [['Resumo', 'Valor']],
    headStyles: { fontStyle: 'bold', textColor: 90 },
    columnStyles: { 1: { halign: 'right' } },
    body: [
      ['Total de receitas', formatMoney(t.income)],
      ['Total de despesas', formatMoney(t.expense)],
      ['  pagas / pendentes', `${formatMoney(t.expensePaid)} / ${formatMoney(t.expensePending)}`],
      ['Resultado (receitas - despesas)', formatMoney(t.net)],
      ['Taxa de economia', `${t.savingsRate.toFixed(1).replace('.', ',')}%`],
      ['Depositado na Caixinha', formatMoney(t.reserveDeposits)],
      ['Retirado da Caixinha', formatMoney(t.reserveWithdrawals)],
    ],
    margin: { left: 40, right: W / 2 },
  });

  if (r.byCategory.length) {
    autoTable(doc, {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      startY: (doc as any).lastAutoTable.finalY + 20,
      head: [['Categoria (despesas)', 'Total', '%']],
      body: r.byCategory.map((c) => [c.name, formatMoney(c.total), `${c.share.toFixed(1).replace('.', ',')}%`]),
      styles: { fontSize: 9 },
      headStyles: { fillColor: [91, 33, 182] },
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' } },
      margin: { left: 40, right: 40 },
    });
  }

  autoTable(doc, {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    startY: (doc as any).lastAutoTable.finalY + 20,
    head: [['Mês', 'Receitas', 'Despesas', 'Resultado', 'Caixinha (fim)']],
    body: r.series.map((p) => [formatMonth(p.month), formatMoney(p.income), formatMoney(p.expense), formatMoney(p.net), formatMoney(p.reserve)]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [91, 33, 182] },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
    margin: { left: 40, right: 40 },
  });

  const rows = rowsFor(r.rows, ctx.accounts, ctx.categories);
  autoTable(doc, {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    startY: (doc as any).lastAutoTable.finalY + 20,
    head: [['Data', 'Tipo', 'Descrição', 'Categoria', 'Conta', 'Status', 'Valor']],
    body: rows.map((x) => [x.data, x.tipo, x.descricao, x.categoria, x.conta.replace('→', '->'), x.status, formatMoney(Math.round(x.valor * 100))]),
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: [91, 33, 182] },
    columnStyles: { 6: { halign: 'right' } },
    margin: { left: 40, right: 40 },
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(140);
    doc.text(`Página ${i} de ${pages}`, W - 40, doc.internal.pageSize.getHeight() - 20, { align: 'right' });
  }
  doc.save(`relatorio-${r.filter.from}-a-${r.filter.to}.pdf`);
}

async function newWorkbook() {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Finanças da Família';
  wb.created = new Date();
  return wb;
}

const BRL = '"R$" #,##0.00;[Red]-"R$" #,##0.00';

function addTransactionsSheet(wb: Awaited<ReturnType<typeof newWorkbook>>, name: string, txs: Transaction[], accounts: Account[], categories: Category[]) {
  const ws = wb.addWorksheet(name);
  ws.columns = [
    { header: 'Data', key: 'data', width: 12 },
    { header: 'Tipo', key: 'tipo', width: 20 },
    { header: 'Descrição', key: 'descricao', width: 34 },
    { header: 'Categoria', key: 'categoria', width: 18 },
    { header: 'Conta', key: 'conta', width: 26 },
    { header: 'Forma de pagamento', key: 'pagamento', width: 18 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Valor', key: 'valor', width: 14, style: { numFmt: BRL } },
    { header: 'Observações', key: 'observacoes', width: 30 },
  ];
  ws.addRows(rowsFor(txs, accounts, categories));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  return ws;
}

export async function exportReportExcel(r: Report, ctx: { familyName: string; accounts: Account[]; categories: Category[] }) {
  const wb = await newWorkbook();
  const s = wb.addWorksheet('Resumo');
  s.columns = [{ width: 36 }, { width: 18, style: { numFmt: BRL } }];
  s.addRow([`Relatório financeiro — ${ctx.familyName}`]).font = { bold: true, size: 14 };
  s.addRow([`Período: ${periodLabel(r)}`]);
  s.addRow([]);
  const t = r.totals;
  s.addRows([
    ['Total de receitas', t.income / 100],
    ['Total de despesas', t.expense / 100],
    ['Despesas pagas', t.expensePaid / 100],
    ['Despesas pendentes', t.expensePending / 100],
    ['Resultado (receitas − despesas)', t.net / 100],
    ['Depositado na Caixinha', t.reserveDeposits / 100],
    ['Retirado da Caixinha', t.reserveWithdrawals / 100],
  ]);
  s.addRow(['Taxa de economia', `${t.savingsRate.toFixed(1)}%`]);

  const c = wb.addWorksheet('Por categoria');
  c.columns = [{ header: 'Categoria', width: 26 }, { header: 'Total', width: 16, style: { numFmt: BRL } }, { header: '%', width: 10 }];
  c.addRows(r.byCategory.map((x) => [x.name, x.total / 100, Number(x.share.toFixed(2))]));
  c.getRow(1).font = { bold: true };

  const m = wb.addWorksheet('Evolução mensal');
  m.columns = [
    { header: 'Mês', width: 20 },
    { header: 'Receitas', width: 16, style: { numFmt: BRL } },
    { header: 'Despesas', width: 16, style: { numFmt: BRL } },
    { header: 'Resultado', width: 16, style: { numFmt: BRL } },
    { header: 'Guardado no mês', width: 16, style: { numFmt: BRL } },
    { header: 'Saldo contas (fim)', width: 18, style: { numFmt: BRL } },
    { header: 'Caixinha (fim)', width: 16, style: { numFmt: BRL } },
  ];
  m.addRows(r.series.map((p) => [formatMonth(p.month), p.income / 100, p.expense / 100, p.net / 100, p.reserveNet / 100, p.available / 100, p.reserve / 100]));
  m.getRow(1).font = { bold: true };

  addTransactionsSheet(wb, 'Lançamentos', r.rows, ctx.accounts, ctx.categories);
  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `relatorio-${r.filter.from}-a-${r.filter.to}.xlsx`);
}

/** Exporta todos os dados em planilha (contas + lançamentos). */
export async function exportAllExcel(snap: Omit<FinanceSnapshot, 'members'>) {
  const wb = await newWorkbook();
  const a = wb.addWorksheet('Contas');
  a.columns = [
    { header: 'Nome', key: 'name', width: 28 },
    { header: 'Instituição', key: 'institution', width: 20 },
    { header: 'Saldo inicial', key: 'initial', width: 16, style: { numFmt: BRL } },
    { header: 'Arquivada', key: 'archived', width: 10 },
  ];
  a.addRows(snap.accounts.map((x) => ({ name: x.name, institution: x.institution ?? '', initial: x.initial_balance_cents / 100, archived: x.archived ? 'Sim' : 'Não' })));
  a.getRow(1).font = { bold: true };
  addTransactionsSheet(wb, 'Lançamentos', [...snap.transactions].sort((x, y) => x.date.localeCompare(y.date)), snap.accounts, snap.categories);
  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `financas-familia-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

// ───────────────────────────── Backup (JSON) ─────────────────────────────
export const BACKUP_VERSION = 1;

export function exportBackup(snap: Omit<FinanceSnapshot, 'members'>) {
  const payload = {
    app: 'gestor-financeiro-familiar',
    version: BACKUP_VERSION,
    exported_at: new Date().toISOString(),
    household: { name: snap.household.name, currency: snap.household.currency, monthly_savings_goal_cents: snap.household.monthly_savings_goal_cents, reserve_goal_cents: snap.household.reserve_goal_cents, reserve_goal_date: snap.household.reserve_goal_date },
    accounts: snap.accounts,
    categories: snap.categories,
    transactions: snap.transactions,
    budgets: snap.budgets,
    scenarios: snap.scenarios,
  };
  downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), `backup-financas-${new Date().toISOString().slice(0, 10)}.json`);
}

export interface ParsedBackup {
  household: Pick<FinanceSnapshot['household'], 'name' | 'currency' | 'monthly_savings_goal_cents' | 'reserve_goal_cents' | 'reserve_goal_date'>;
  data: Omit<FinanceSnapshot, 'household' | 'members'>;
}

/** Valida a estrutura do backup antes de restaurar. */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Arquivo inválido: não é um JSON.');
  }
  const b = raw as Record<string, unknown>;
  if (b?.app !== 'gestor-financeiro-familiar') throw new Error('Este arquivo não é um backup deste aplicativo.');
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION) throw new Error('Versão de backup não suportada.');
  for (const k of ['accounts', 'categories', 'transactions', 'budgets', 'scenarios']) if (!Array.isArray(b[k])) throw new Error(`Backup incompleto: falta “${k}”.`);
  const txs = b.transactions as Transaction[];
  const accIds = new Set((b.accounts as Account[]).map((a) => a.id));
  for (const t of txs) {
    if (!t.id || !t.kind || !Number.isInteger(t.amount_cents) || t.amount_cents <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) throw new Error('Backup contém lançamentos inválidos.');
    if ((t.account_id && !accIds.has(t.account_id)) || (t.to_account_id && !accIds.has(t.to_account_id))) throw new Error('Backup contém lançamentos ligados a contas inexistentes.');
  }
  return {
    household: b.household as ParsedBackup['household'],
    data: { accounts: b.accounts as Account[], categories: b.categories as Category[], transactions: txs, budgets: b.budgets as ParsedBackup['data']['budgets'], scenarios: b.scenarios as ParsedBackup['data']['scenarios'] },
  };
}
