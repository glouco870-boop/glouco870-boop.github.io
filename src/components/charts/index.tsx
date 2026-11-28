import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipProps } from 'recharts';
import { formatMoney, formatMoneyCompact } from '@/domain/money';
import { formatMonthShort } from '@/domain/dates';
import type { CategorySlice } from '@/domain/summary';

/** Paleta de séries (validada para daltonismo nas posições adjacentes). */
export const SERIES = {
  income: '#2a78d6',
  expense: '#eb6834',
  net: '#1baf7a',
  reserve: '#6250d6',
  available: '#2a78d6',
  real: '#1baf7a',
  muted: '#c3c2b7',
};

const AXIS = { stroke: '#898781', fontSize: 11, tickLine: false, axisLine: false } as const;
const GRID = <CartesianGrid vertical={false} stroke="#e7e5e0" strokeDasharray="0" />;

function MoneyTooltip({ active, payload, label, labelFormatter }: TooltipProps<number, string> & { labelFormatter?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-44 rounded-lg bg-surface px-3 py-2 text-xs shadow-[var(--shadow-pop)]">
      <p className="mb-1.5 font-medium text-ink">{labelFormatter ? labelFormatter(String(label)) : label}</p>
      {payload.map((p) => (
        <div key={p.dataKey as string} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-ink-2">
            <span className="size-2 rounded-full" style={{ background: p.color }} />
            {p.name}
          </span>
          <span className="num font-medium text-ink">{formatMoney(Number(p.value))}</span>
        </div>
      ))}
    </div>
  );
}

const legendStyle = { fontSize: 12, color: '#52514e', paddingTop: 8 };
const legendFormatter = (v: string) => <span style={{ color: '#52514e' }}>{v}</span>;

export interface SeriesDef {
  key: string;
  name: string;
  color: string;
  dashed?: boolean;
}

/** Barras agrupadas por mês (ex.: receitas × despesas). */
export function MonthlyBars({ data, series, height = 260 }: { data: object[]; series: SeriesDef[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} barGap={2} barCategoryGap="28%" margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
        {GRID}
        <XAxis dataKey="month" tickFormatter={formatMonthShort} {...AXIS} dy={6} />
        <YAxis tickFormatter={(v) => formatMoneyCompact(v)} {...AXIS} width={64} />
        <Tooltip cursor={{ fill: '#f2f1ee' }} content={<MoneyTooltip labelFormatter={formatMonthShort} />} />
        <ReferenceLine y={0} stroke="#c3c2b7" />
        {series.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={legendStyle} formatter={legendFormatter} />}
        {series.map((s) => (
          <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={28} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Linhas ao longo do tempo (meses ou anos). */
export function TrendLines({ data, series, xKey = 'month', xFormatter = formatMonthShort, height = 260, area = false }: { data: object[]; series: SeriesDef[]; xKey?: string; xFormatter?: (v: string) => string; height?: number; area?: boolean }) {
  const Chart = area ? AreaChart : LineChart;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <Chart data={data} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={0.18} />
              <stop offset="100%" stopColor={s.color} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        {GRID}
        <XAxis dataKey={xKey} tickFormatter={xFormatter} {...AXIS} dy={6} minTickGap={16} />
        <YAxis tickFormatter={(v) => formatMoneyCompact(v)} {...AXIS} width={64} />
        <Tooltip cursor={{ stroke: '#c3c2b7', strokeWidth: 1 }} content={<MoneyTooltip labelFormatter={xFormatter} />} />
        {series.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={legendStyle} formatter={legendFormatter} />}
        {series.map((s) =>
          area ? (
            <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} fill={`url(#grad-${s.key})`} strokeDasharray={s.dashed ? '5 4' : undefined} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
          ) : (
            <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? '5 4' : undefined} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
          ),
        )}
      </Chart>
    </ResponsiveContainer>
  );
}

/** Distribuição por categoria como ranking com barras (rótulos sempre visíveis). */
export function CategoryBreakdown({ slices, max = 6, onSelect }: { slices: CategorySlice[]; max?: number; onSelect?: (id: string | null) => void }) {
  const top = slices.slice(0, max);
  const rest = slices.slice(max);
  const rows = rest.length ? [...top, { categoryId: '__rest', name: `Outras (${rest.length})`, color: '#a8a29e', total: rest.reduce((a, s) => a + s.total, 0), share: rest.reduce((a, s) => a + s.share, 0) }] : top;
  const biggest = Math.max(...rows.map((r) => r.total), 1);
  return (
    <ul className="space-y-3">
      {rows.map((s) => (
        <li key={s.categoryId ?? 'none'}>
          <button type="button" disabled={!onSelect || s.categoryId === '__rest'} onClick={() => onSelect?.(s.categoryId)} className="group w-full text-left disabled:cursor-default">
            <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
              <span className="flex min-w-0 items-center gap-2">
                <span className="size-2 shrink-0 rounded-full" style={{ background: s.color }} />
                <span className="truncate text-ink-2 group-enabled:group-hover:text-ink">{s.name}</span>
              </span>
              <span className="shrink-0">
                <span className="num font-medium">{formatMoney(s.total)}</span>
                <span className="num ml-2 inline-block w-11 text-right text-xs text-muted">{s.share.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</span>
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-subtle">
              <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${(s.total / biggest) * 100}%`, background: s.color }} />
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}
