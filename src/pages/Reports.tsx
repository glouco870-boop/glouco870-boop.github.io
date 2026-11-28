import { FileSpreadsheet, FileText, Filter } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useFinance } from '@/store/finance';
import { buildReport, type ReportFilter } from '@/domain/reports';
import { currentMonth, formatDate, monthEnd, monthStart, type MonthKey } from '@/domain/dates';
import { formatMoney, formatPct } from '@/domain/money';
import { KIND_LABEL, type TxKind } from '@/domain/types';
import { Button, Card, CardHeader, EmptyState, Field, Input, PageHeader, Select } from '@/components/ui';
import { Money } from '@/components/ui/finance';
import { toast } from '@/components/ui/feedback';
import { MonthPicker } from '@/components/ui/MonthPicker';
import { CategoryBreakdown, MonthlyBars, SERIES, TrendLines } from '@/components/charts';
import { TransactionList } from '@/components/TransactionList';
import { exportReportExcel, exportReportPdf } from '@/lib/export';

type PeriodMode = 'month' | 'year' | 'custom';

export default function Reports() {
  const { transactions, accounts, categories, household } = useFinance();
  const [mode, setMode] = useState<PeriodMode>('year');
  const [month, setMonth] = useState<MonthKey>(currentMonth());
  const [year, setYear] = useState(Number(currentMonth().slice(0, 4)));
  const [from, setFrom] = useState(monthStart(currentMonth()));
  const [to, setTo] = useState(monthEnd(currentMonth()));
  const [categoryId, setCategoryId] = useState<string>('all');
  const [kind, setKind] = useState<TxKind | 'all'>('all');
  const [busy, setBusy] = useState<'pdf' | 'xlsx' | null>(null);

  const years = useMemo(() => {
    const ys = new Set(transactions.map((t) => Number(t.date.slice(0, 4))));
    ys.add(Number(currentMonth().slice(0, 4)));
    return [...ys].sort((a, b) => b - a);
  }, [transactions]);

  const filter: ReportFilter | null = useMemo(() => {
    const range =
      mode === 'month' ? { from: monthStart(month), to: monthEnd(month) } : mode === 'year' ? { from: `${year}-01-01`, to: `${year}-12-31` } : from && to && from <= to ? { from, to } : null;
    return range ? { ...range, categoryId, kind } : null;
  }, [mode, month, year, from, to, categoryId, kind]);

  const report = useMemo(() => (filter ? buildReport(transactions, accounts, categories, filter) : null), [filter, transactions, accounts, categories]);
  const ctx = { familyName: household?.name ?? 'Família', accounts, categories };

  async function exportAs(type: 'pdf' | 'xlsx') {
    if (!report) return;
    setBusy(type);
    try {
      if (type === 'pdf') await exportReportPdf(report, ctx);
      else await exportReportExcel(report, ctx);
      toast.success(type === 'pdf' ? 'PDF gerado.' : 'Planilha gerada.');
    } catch (e) {
      toast.error(`Falha ao exportar: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(null);
    }
  }

  const t = report?.totals;
  const savingsSeries = report?.series.map((p) => ({ ...p, rate: p.income ? Math.round((p.net / p.income) * 100) : 0 }));

  return (
    <>
      <PageHeader
        title="Relatórios"
        description="Análise por período, categoria e tipo de movimentação."
        actions={
          <>
            <Button variant="secondary" icon={<FileText className="size-4" />} loading={busy === 'pdf'} disabled={!report} onClick={() => exportAs('pdf')}>PDF</Button>
            <Button variant="secondary" icon={<FileSpreadsheet className="size-4" />} loading={busy === 'xlsx'} disabled={!report} onClick={() => exportAs('xlsx')}>Excel</Button>
          </>
        }
      />

      <Card className="mb-4 p-4">
        <div className="mb-3 flex items-center gap-2 text-[13px] font-medium text-ink-2"><Filter className="size-4" /> Filtros</div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Período">
            <Select value={mode} onChange={(e) => setMode(e.target.value as PeriodMode)}>
              <option value="month">Mês</option>
              <option value="year">Ano</option>
              <option value="custom">Personalizado</option>
            </Select>
          </Field>
          {mode === 'month' && (
            <Field label="Mês"><MonthPicker value={month} onChange={setMonth} /></Field>
          )}
          {mode === 'year' && (
            <Field label="Ano">
              <Select value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((y) => <option key={y}>{y}</option>)}</Select>
            </Field>
          )}
          {mode === 'custom' && (
            <div className="grid grid-cols-2 gap-2 sm:col-span-1">
              <Field label="De"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
              <Field label="Até"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
            </div>
          )}
          <Field label="Categoria">
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="all">Todas</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.kind === 'income' ? 'receita' : 'despesa'})</option>)}
            </Select>
          </Field>
          <Field label="Tipo de movimentação">
            <Select value={kind} onChange={(e) => setKind(e.target.value as TxKind | 'all')}>
              <option value="all">Todos</option>
              {(Object.keys(KIND_LABEL) as TxKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </Select>
          </Field>
        </div>
        {mode === 'custom' && from > to && <p className="mt-2 text-xs text-neg">A data inicial precisa ser anterior à final.</p>}
      </Card>

      {report && t && (
        <div className="space-y-4">
          <p className="text-xs text-muted">{formatDate(report.filter.from)} a {formatDate(report.filter.to)} · {report.rows.length} lançamento(s)</p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Total de receitas" value={t.income} />
            <Tile label="Total de despesas" value={t.expense} />
            <Tile label="Resultado" value={t.net} signed sub={t.income ? `${formatPct(t.savingsRate, 0)} da receita economizada` : undefined} />
            <Tile label="Guardado na Caixinha" value={t.reserveNet} sub={`${formatMoney(t.reserveDeposits)} depositado · ${formatMoney(t.reserveWithdrawals)} retirado`} />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.5fr_1fr]">
            <Card>
              <CardHeader title="Evolução dos gastos" subtitle="Receitas e despesas por mês" />
              <div className="px-3 pb-4">
                <MonthlyBars data={report.series} series={[{ key: 'income', name: 'Receitas', color: SERIES.income }, { key: 'expense', name: 'Despesas', color: SERIES.expense }]} />
              </div>
            </Card>
            <Card>
              <CardHeader title="Categorias que mais consomem" />
              <div className="px-5 pb-5">
                {report.byCategory.length ? <CategoryBreakdown slices={report.byCategory} max={8} onSelect={(id) => id && setCategoryId(id)} /> : <p className="py-8 text-center text-sm text-muted">Sem despesas no período.</p>}
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title="Evolução da economia familiar" subtitle="Receitas − despesas em cada mês" />
              <div className="px-3 pb-4">
                <MonthlyBars data={savingsSeries ?? []} series={[{ key: 'net', name: 'Resultado do mês', color: SERIES.net }]} />
              </div>
            </Card>
            <Card>
              <CardHeader title="Evolução da reserva" subtitle="Saldo da Caixinha ao fim de cada mês" />
              <div className="px-3 pb-4">
                <TrendLines area data={report.series} series={[{ key: 'reserve', name: 'Caixinha', color: SERIES.reserve }]} />
              </div>
            </Card>
          </div>

          {report.incomeByCategory.length > 0 && (
            <Card>
              <CardHeader title="Receitas por categoria" />
              <div className="px-5 pb-5"><CategoryBreakdown slices={report.incomeByCategory} /></div>
            </Card>
          )}

          <Card className="overflow-hidden">
            <CardHeader title="Lançamentos do período" />
            <TransactionList items={report.rows} emptyState={<EmptyState icon={<Filter className="size-5" />} title="Nenhum lançamento com esses filtros" />} />
          </Card>
        </div>
      )}
    </>
  );
}

const Tile = ({ label, value, sub, signed }: { label: string; value: number; sub?: string; signed?: boolean }) => (
  <Card className="p-4">
    <p className="text-[13px] text-muted">{label}</p>
    <Money cents={value} signed={signed} className="mt-1 block text-xl font-semibold" />
    {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
  </Card>
);
