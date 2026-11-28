import { Info, Save, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useFinance } from '@/store/finance';
import { useBalances } from '@/hooks/useFinanceView';
import { DEFAULT_RETIREMENT, realAnnualPct, simulateRetirement, validateRetirement } from '@/domain/retirement';
import { centsToInput, formatMoney, formatPct, parseMoney } from '@/domain/money';
import type { RetirementParams } from '@/domain/types';
import { Badge, Button, Card, CardHeader, ErrorList, Field, Input, MoneyInput, PageHeader, Segmented, Switch, cn } from '@/components/ui';
import { confirm, toast } from '@/components/ui/feedback';
import { SERIES, TrendLines } from '@/components/charts';

type Form = Record<keyof RetirementParams, string | boolean>;
const toForm = (p: RetirementParams): Form => ({
  currentAge: String(p.currentAge),
  retirementAge: String(p.retirementAge),
  currentSavings: centsToInput(p.currentSavings),
  monthlyContribution: centsToInput(p.monthlyContribution),
  annualReturnPct: String(p.annualReturnPct).replace('.', ','),
  annualInflationPct: String(p.annualInflationPct).replace('.', ','),
  desiredMonthlyIncome: centsToInput(p.desiredMonthlyIncome),
  lifeExpectancy: String(p.lifeExpectancy),
  adjustContributionForInflation: p.adjustContributionForInflation,
});
const num = (s: string) => Number(String(s).replace(/\./g, '').replace(',', '.'));
const pctNum = (s: string) => Number(String(s).replace(',', '.'));

function parseForm(f: Form): RetirementParams | string {
  const p: RetirementParams = {
    currentAge: num(f.currentAge as string),
    retirementAge: num(f.retirementAge as string),
    currentSavings: parseMoney(f.currentSavings as string || '0') ?? NaN,
    monthlyContribution: parseMoney(f.monthlyContribution as string || '0') ?? NaN,
    annualReturnPct: pctNum(f.annualReturnPct as string),
    annualInflationPct: pctNum(f.annualInflationPct as string),
    desiredMonthlyIncome: parseMoney(f.desiredMonthlyIncome as string || '0') ?? NaN,
    lifeExpectancy: num(f.lifeExpectancy as string),
    adjustContributionForInflation: f.adjustContributionForInflation as boolean,
  };
  if (Object.values(p).some((v) => typeof v === 'number' && !Number.isFinite(v))) return 'Preencha todos os campos com números válidos.';
  return validateRetirement(p) ?? p;
}

export default function Retirement() {
  const { scenarios, saveScenario, deleteScenario } = useFinance();
  const { reserve } = useBalances();
  const [form, setForm] = useState<Form>(() => toForm(scenarios[0]?.params ?? { ...DEFAULT_RETIREMENT, currentSavings: Math.max(reserve.balance, 0) }));
  const [view, setView] = useState<'real' | 'nominal'>('real');
  const [activeScenario, setActiveScenario] = useState<string | null>(scenarios[0]?.id ?? null);
  const [scenarioName, setScenarioName] = useState(scenarios[0]?.name ?? '');

  const parsed = useMemo(() => parseForm(form), [form]);
  const params = typeof parsed === 'string' ? null : parsed;
  const result = useMemo(() => (params ? simulateRetirement(params) : null), [params]);

  // Cenários de sensibilidade: rentabilidade ±2 p.p. e aporte ±50%
  const sensitivity = useMemo(() => {
    if (!params) return null;
    const variants = [
      { key: 'cons', name: 'Conservador', p: { ...params, annualReturnPct: params.annualReturnPct - 2 } },
      { key: 'base', name: 'Atual', p: params },
      { key: 'otim', name: 'Otimista', p: { ...params, annualReturnPct: params.annualReturnPct + 2 } },
      { key: 'more', name: 'Aporte +50%', p: { ...params, monthlyContribution: Math.round(params.monthlyContribution * 1.5) } },
    ];
    return variants.map((v) => ({ ...v, r: simulateRetirement(v.p) }));
  }, [params]);

  const chartData = useMemo(
    () =>
      result?.years.map((y) => ({
        age: String(Math.round(y.age)),
        balance: view === 'real' ? y.balanceReal : y.balance,
        contributed: y.contributed,
      })) ?? [],
    [result, view],
  );
  const compareData = useMemo(() => {
    if (!sensitivity) return [];
    return sensitivity[0].r.years.map((y, i) => {
      const row: Record<string, string | number> = { age: String(Math.round(y.age)) };
      for (const s of sensitivity) row[s.key] = view === 'real' ? s.r.years[i].balanceReal : s.r.years[i].balance;
      return row;
    });
  }, [sensitivity, view]);

  const set = (k: keyof RetirementParams) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save(asNew: boolean) {
    if (!params) return toast.error('Corrija os campos antes de salvar.');
    const name = scenarioName.trim() || `Cenário ${scenarios.length + 1}`;
    const r = await saveScenario(name, params, asNew ? undefined : activeScenario ?? undefined);
    if (!r.ok) return toast.error(r.errors[0]);
    toast.success('Cenário salvo.');
    if (asNew || !activeScenario) setActiveScenario(useFinance.getState().scenarios.at(-1)?.id ?? null);
  }

  return (
    <>
      <PageHeader title="Aposentadoria" description="Simule o patrimônio de longo prazo com juros compostos e inflação." />

      <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-warn/20 bg-warn-soft px-4 py-3 text-[13px] text-warn">
        <Info className="mt-0.5 size-4 shrink-0" />
        <p>
          <strong>Projeções são estimativas, não garantias de retorno.</strong> Rentabilidade e inflação reais variam ao longo do tempo. Valores “em poder de compra de hoje” descontam a
          inflação informada. Esta calculadora não realiza investimentos e não constitui recomendação financeira.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_1fr]">
        <Card className="p-5">
          {scenarios.length > 0 && (
            <div className="mb-4">
              <p className="mb-1.5 text-[13px] font-medium text-ink-2">Cenários salvos</p>
              <div className="flex flex-wrap gap-1.5">
                {scenarios.map((s) => (
                  <span key={s.id} className={cn('inline-flex items-center rounded-lg border text-[13px]', activeScenario === s.id ? 'border-brand-600 bg-brand-soft text-brand' : 'border-line')}>
                    <button className="px-2.5 py-1" onClick={() => { setForm(toForm(s.params)); setActiveScenario(s.id); setScenarioName(s.name); }}>{s.name}</button>
                    <button
                      aria-label={`Excluir ${s.name}`}
                      className="pr-2 text-muted hover:text-neg"
                      onClick={async () => {
                        if (!(await confirm({ title: 'Excluir cenário', message: `Excluir “${s.name}”?`, danger: true, confirmLabel: 'Excluir' }))) return;
                        await deleteScenario(s.id);
                        if (activeScenario === s.id) setActiveScenario(null);
                      }}
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Idade atual"><Input inputMode="numeric" value={form.currentAge as string} onChange={set('currentAge')} /></Field>
            <Field label="Aposentar aos"><Input inputMode="numeric" value={form.retirementAge as string} onChange={set('retirementAge')} /></Field>
            <Field label="Já acumulado" className="col-span-2" hint={<button type="button" className="text-brand hover:underline" onClick={() => setForm((f) => ({ ...f, currentSavings: centsToInput(Math.max(reserve.balance, 0)) }))}>Usar saldo da Caixinha ({formatMoney(reserve.balance)})</button>}>
              <MoneyInput value={form.currentSavings as string} onChange={set('currentSavings')} />
            </Field>
            <Field label="Aporte mensal" className="col-span-2"><MoneyInput value={form.monthlyContribution as string} onChange={set('monthlyContribution')} /></Field>
            <Field label="Rentabilidade (% a.a.)"><Input inputMode="decimal" value={form.annualReturnPct as string} onChange={set('annualReturnPct')} /></Field>
            <Field label="Inflação (% a.a.)"><Input inputMode="decimal" value={form.annualInflationPct as string} onChange={set('annualInflationPct')} /></Field>
            <Field label="Renda desejada (hoje)" className="col-span-2" hint="Em valores de hoje, por mês."><MoneyInput value={form.desiredMonthlyIncome as string} onChange={set('desiredMonthlyIncome')} /></Field>
            <Field label="Expectativa de vida" className="col-span-2" hint="Usada para a renda que consome o patrimônio."><Input inputMode="numeric" value={form.lifeExpectancy as string} onChange={set('lifeExpectancy')} /></Field>
            <div className="col-span-2">
              <Switch checked={form.adjustContributionForInflation as boolean} onChange={(v) => setForm((f) => ({ ...f, adjustContributionForInflation: v }))} label="Corrigir aporte pela inflação todo ano" />
            </div>
          </div>
          {typeof parsed === 'string' && <div className="mt-4"><ErrorList errors={[parsed]} /></div>}

          <div className="mt-5 border-t border-line pt-4">
            <Field label="Nome do cenário"><Input value={scenarioName} onChange={(e) => setScenarioName(e.target.value)} placeholder="Ex.: Plano base" maxLength={60} /></Field>
            <div className="mt-3 flex gap-2">
              {activeScenario && <Button variant="secondary" size="sm" onClick={() => save(false)}>Atualizar</Button>}
              <Button size="sm" icon={<Save className="size-3.5" />} onClick={() => save(true)}>Salvar como novo</Button>
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          {result && params && (
            <>
              <div className="grid grid-cols-2 gap-3 2xl:grid-cols-4">
                <ResultTile label="Patrimônio projetado" value={result.finalNominal} sub={`aos ${params.retirementAge} anos (nominal)`} />
                <ResultTile label="Em poder de compra de hoje" value={result.finalReal} sub={`inflação de ${formatPct(params.annualInflationPct)} a.a.`} accent />
                <ResultTile label="Total aportado" value={result.totalContributed} sub="inclui o já acumulado" />
                <ResultTile label="Rendimentos estimados" value={result.totalEarnings} sub="nominais" />
              </div>

              <Card className="p-5">
                <div className="grid gap-5 sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-muted">Renda vivendo só dos rendimentos</p>
                    <p className="num mt-0.5 text-xl font-semibold">{formatMoney(result.perpetualIncomeReal)}<span className="text-sm font-normal text-muted">/mês</span></p>
                    <p className="text-[11px] text-muted">preserva o patrimônio · valores de hoje</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Renda consumindo até {params.lifeExpectancy} anos</p>
                    <p className="num mt-0.5 text-xl font-semibold">{formatMoney(result.drawdownIncomeReal)}<span className="text-sm font-normal text-muted">/mês</span></p>
                    <p className="text-[11px] text-muted">patrimônio zera no fim · valores de hoje</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Renda desejada</p>
                    <p className="num mt-0.5 text-xl font-semibold">{formatMoney(params.desiredMonthlyIncome)}<span className="text-sm font-normal text-muted">/mês</span></p>
                    {result.reachesGoal ? <Badge tone="pos">Alcançável neste cenário</Badge> : <Badge tone="warn">Abaixo do desejado</Badge>}
                  </div>
                </div>
                {!result.reachesGoal && (
                  <p className="mt-4 rounded-lg bg-subtle px-3 py-2 text-[13px] text-ink-2">
                    Para viver dos rendimentos com {formatMoney(params.desiredMonthlyIncome)}/mês, seria preciso cerca de <strong>{formatMoney(result.requiredCapitalReal)}</strong> (valores de hoje)
                    {result.requiredMonthlyContribution != null && result.monthlyRealRate > 0 && <> — um aporte de aproximadamente <strong>{formatMoney(result.requiredMonthlyContribution)}/mês</strong> corrigido pela inflação</>}.
                    {result.monthlyRealRate <= 0 && ' Com rentabilidade real zero ou negativa, o patrimônio não gera renda sem ser consumido.'}
                  </p>
                )}
                <p className="mt-3 text-[11px] text-muted">Rentabilidade real (acima da inflação): {formatPct(realAnnualPct(params.annualReturnPct, params.annualInflationPct), 2)} a.a.</p>
              </Card>

              <Card>
                <CardHeader
                  title="Evolução patrimonial"
                  subtitle="Por idade"
                  action={<Segmented value={view} onChange={setView} options={[{ value: 'real', label: 'Valores de hoje' }, { value: 'nominal', label: 'Nominal' }]} />}
                />
                <div className="px-3 pb-4">
                  <TrendLines
                    area
                    xKey="age"
                    xFormatter={(a) => `${a} anos`}
                    data={chartData}
                    series={[
                      { key: 'balance', name: view === 'real' ? 'Patrimônio (valores de hoje)' : 'Patrimônio (nominal)', color: SERIES.reserve },
                      { key: 'contributed', name: 'Total aportado (nominal)', color: SERIES.muted, dashed: true },
                    ]}
                    height={280}
                  />
                </div>
              </Card>

              {sensitivity && (
                <Card>
                  <CardHeader title="Comparar cenários" subtitle="Rentabilidade ±2 p.p. e aporte 50% maior" />
                  <div className="px-3">
                    <TrendLines
                      xKey="age"
                      xFormatter={(a) => `${a} anos`}
                      data={compareData}
                      series={[
                        { key: 'cons', name: 'Conservador', color: SERIES.expense },
                        { key: 'base', name: 'Atual', color: SERIES.reserve },
                        { key: 'otim', name: 'Otimista', color: SERIES.net },
                        { key: 'more', name: 'Aporte +50%', color: SERIES.income, dashed: true },
                      ]}
                      height={240}
                    />
                  </div>
                  <div className="overflow-x-auto px-5 pb-5">
                    <table className="mt-2 w-full min-w-[480px] text-sm">
                      <thead>
                        <tr className="text-left text-[11px] uppercase tracking-wide text-muted">
                          <th className="py-2 font-medium">Cenário</th>
                          <th className="py-2 text-right font-medium">Rentab.</th>
                          <th className="py-2 text-right font-medium">Aporte</th>
                          <th className="py-2 text-right font-medium">Patrimônio (hoje)</th>
                          <th className="py-2 text-right font-medium">Renda (hoje)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line/70">
                        {sensitivity.map((s) => (
                          <tr key={s.key} className={cn(s.key === 'base' && 'font-medium')}>
                            <td className="py-2">{s.name}</td>
                            <td className="num py-2 text-right">{formatPct(s.p.annualReturnPct)}</td>
                            <td className="num py-2 text-right">{formatMoney(s.p.monthlyContribution)}</td>
                            <td className="num py-2 text-right">{formatMoney(s.r.finalReal)}</td>
                            <td className="num py-2 text-right">{formatMoney(s.r.perpetualIncomeReal)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}

function ResultTile({ label, value, sub, accent }: { label: string; value: number; sub: string; accent?: boolean }) {
  return (
    <Card className={cn('p-4', accent && 'bg-brand-soft shadow-none ring-1 ring-brand-line')}>
      <p className={cn('text-xs', accent ? 'text-brand' : 'text-muted')}>{label}</p>
      <p className={cn('num mt-1 break-words text-lg font-semibold tracking-tight sm:text-xl', accent && 'text-brand')}>{formatMoney(value)}</p>
      <p className="text-[11px] text-muted">{sub}</p>
    </Card>
  );
}
