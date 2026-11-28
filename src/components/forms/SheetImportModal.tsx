import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useFinance } from '@/store/finance';
import { buildImportRows, monthCheck, type SheetMonth } from '@/domain/sheetImport';
import { formatMoney } from '@/domain/money';
import { formatMonth } from '@/domain/dates';
import { HISTORY_ACCOUNT_NAME } from '@/data/defaults';
import { Badge, Button, ErrorList, Field, Input, Modal, Select, cn } from '@/components/ui';
import { toast } from '@/components/ui/feedback';

const HISTORY = '__history__';

/** Revisão da planilha antes de importar: ano, conta, categoria de cada linha e o que já existe. */
export function SheetImportModal({ fileName, months, onClose }: { fileName: string; months: SheetMonth[]; onClose: () => void }) {
  const { transactions, categories, accounts, importSheetExpenses } = useFinance();
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [target, setTarget] = useState<string>(HISTORY);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [categoryOverride, setCategoryOverride] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const yearNum = Number(year);
  const yearValid = Number.isInteger(yearNum) && yearNum >= 2000 && yearNum <= 2100;
  const rows = useMemo(() => (yearValid ? buildImportRows(months, yearNum, transactions) : []), [months, yearNum, yearValid, transactions]);
  const rowId = (r: { month: number; label: string }) => `${r.month}|${r.label}`;
  const selected = rows.filter((r) => !r.duplicate && !excluded.has(rowId(r)));
  const selectedTotal = selected.reduce((a, r) => a + r.amount_cents, 0);
  const expenseCategories = categories.filter((c) => c.kind === 'expense').map((c) => c.name);
  const activeAccounts = accounts.filter((a) => !a.archived);
  const filledMonths = months.filter((m) => m.items.length > 0);
  const emptyMonths = months.filter((m) => m.items.length === 0);

  async function submit() {
    if (!yearValid) return setErrors(['Informe um ano válido.']);
    if (!selected.length) return setErrors(['Nenhum lançamento novo selecionado.']);
    setBusy(true);
    const r = await importSheetExpenses(
      selected.map((row) => ({ ...row, categoryName: categoryOverride[rowId(row)] ?? row.categoryName })),
      target === HISTORY ? { history: true } : { accountId: target },
      fileName,
    );
    setBusy(false);
    if (!r.ok) return setErrors(r.errors);
    toast.success(`${r.imported} despesa(s) importada(s).`);
    onClose();
  }

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title="Importar planilha de despesas"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button onClick={submit} loading={busy} disabled={!selected.length}>
            Importar {selected.length} despesa(s) · {formatMoney(selectedTotal)}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <p className="text-[13px] text-ink-2">
          Encontrei {filledMonths.length} mês(es) com valores em <b>{fileName}</b>.
          {emptyMonths.length > 0 && <> Ignorados por estarem zerados: {emptyMonths.map((m) => m.title.replace(/.*M[ÊE]S\s*/i, '').toLowerCase()).join(', ')}.</>}
          {' '}Cada despesa entra no dia 1º do mês, como paga. Você pode trocar a categoria ou desmarcar linhas.
        </p>

        <div className="grid gap-4 sm:grid-cols-[120px_1fr]">
          <Field label="Ano da planilha"><Input inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))} /></Field>
          <Field
            label="Conta de pagamento"
            hint={target === HISTORY ? `Recomendado para meses passados: cria a conta arquivada “${HISTORY_ACCOUNT_NAME}” e não altera o saldo das suas contas reais.` : 'As despesas serão descontadas do saldo desta conta.'}
          >
            <Select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value={HISTORY}>Histórico — não mexer nos saldos</option>
              {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          </Field>
        </div>

        {filledMonths.length === 0 && <p className="rounded-xl bg-canvas p-4 text-sm text-muted">Nenhum bloco “PLANILHA DESPESAS - MÊS …” com valores foi encontrado neste arquivo.</p>}

        {yearValid && filledMonths.map((m) => {
          const check = monthCheck(m);
          const monthRows = rows.filter((r) => r.month === m.month);
          return (
            <section key={`${m.month}-${m.title}`} className="rounded-xl border border-line">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
                <span className="text-sm font-medium first-letter:uppercase">{formatMonth(`${yearNum}-${String(m.month).padStart(2, '0')}`)}</span>
                <span className={cn('flex items-center gap-1.5 text-xs', check.matches ? 'text-pos' : 'text-warn')}>
                  {check.matches ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
                  <span className="num">{formatMoney(check.parsed)}</span>
                  {check.matches ? ' · confere com o TOTAL da planilha' : ` · TOTAL da planilha: ${formatMoney(check.sheet ?? 0)}`}
                </span>
              </header>
              <ul>
                {monthRows.map((r) => {
                  const id = rowId(r);
                  const checked = !r.duplicate && !excluded.has(id);
                  return (
                    <li key={r.key} className={cn('grid grid-cols-[auto_1fr_auto] items-center gap-3 px-4 py-2 sm:grid-cols-[auto_1fr_180px_96px]', !checked && 'opacity-55')}>
                      <input
                        type="checkbox"
                        aria-label={`Importar ${r.description}`}
                        checked={checked}
                        disabled={r.duplicate}
                        onChange={(e) => setExcluded((prev) => { const n = new Set(prev); e.target.checked ? n.delete(id) : n.add(id); return n; })}
                        className="size-4 accent-[var(--color-brand)]"
                      />
                      <span className="min-w-0 truncate text-sm">
                        {r.description}
                        {r.duplicate && <Badge className="ml-2">Já importado</Badge>}
                      </span>
                      <Select
                        aria-label={`Categoria de ${r.description}`}
                        className="col-span-3 col-start-2 h-8 text-xs sm:col-span-1 sm:col-start-auto"
                        value={categoryOverride[id] ?? r.categoryName}
                        disabled={!checked}
                        onChange={(e) => setCategoryOverride((p) => ({ ...p, [id]: e.target.value }))}
                      >
                        {[...new Set([r.categoryName, ...expenseCategories])].map((n) => <option key={n} value={n}>{n}{!expenseCategories.includes(n) ? ' (nova)' : ''}</option>)}
                      </Select>
                      <span className="num row-start-1 col-start-3 text-right text-sm sm:row-start-auto sm:col-start-auto">{formatMoney(r.amount_cents)}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}

        <ErrorList errors={errors} />
      </div>
    </Modal>
  );
}
