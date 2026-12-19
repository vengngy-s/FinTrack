import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useChartTheme } from '@/hooks/useChartTheme'
import { StatusBadge, UtilizationBar } from './Status'
import type { BudgetLine, CategoryStat, MonthRow } from '@/lib/analytics'
import { budgetStatus, formatUtilization } from '@/lib/budget'
import { formatAmount, formatUSD } from '@/lib/money'
import { ChartEmpty, Legend, TooltipBox, axisMoney } from './ChartCard'

const dollars = (c: number) => c / 100
type TipProps = { active?: boolean; payload?: { payload: Record<string, unknown> }[] }

function useAxes() {
  const t = useChartTheme()
  return {
    t,
    grid: <CartesianGrid vertical={false} stroke={t.grid} strokeWidth={1} />,
    xProps: { dataKey: 'label', tick: { fill: t.text, fontSize: 11 }, tickLine: false, axisLine: { stroke: t.axis }, interval: 'preserveStartEnd' as const, minTickGap: 8 },
    yProps: { tick: { fill: t.text, fontSize: 11 }, tickLine: false, axisLine: false, width: 52, tickFormatter: axisMoney },
  }
}

/** A. Income vs expenses vs savings contributions, per month. */
export function IncomeExpenseChart({ rows }: { rows: MonthRow[] }) {
  const { t, grid, xProps, yProps } = useAxes()
  if (!rows.some((r) => r.income || r.expenses || r.contributions)) return <ChartEmpty />
  const data = rows.map((r) => ({ label: r.label, income: dollars(r.income), expenses: dollars(r.expenses), savings: dollars(r.contributions), raw: r }))
  const Tip = ({ active, payload }: TipProps) => {
    if (!active || !payload?.length) return null
    const r = payload[0].payload.raw as MonthRow
    return <TooltipBox title={r.label} rows={[
      { label: 'Income', value: formatUSD(r.income), color: t.income },
      { label: 'Expenses', value: formatUSD(r.expenses), color: t.expense },
      { label: 'Savings', value: formatUSD(r.contributions), color: t.savings },
    ]} />
  }
  return (
    <>
      <div className="h-[240px]">
        <ResponsiveContainer>
          <BarChart data={data} barGap={2} barCategoryGap="22%" margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            {grid}
            <XAxis {...xProps} />
            <YAxis {...yProps} />
            <Tooltip content={<Tip />} cursor={{ fill: t.grid, opacity: 0.5 }} />
            <Bar dataKey="income" name="Income" fill={t.income} radius={[4, 4, 0, 0]} maxBarSize={22} />
            <Bar dataKey="expenses" name="Expenses" fill={t.expense} radius={[4, 4, 0, 0]} maxBarSize={22} />
            <Bar dataKey="savings" name="Savings" fill={t.savings} radius={[4, 4, 0, 0]} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legend items={[{ label: 'Income', color: t.income }, { label: 'Expenses', color: t.expense }, { label: 'Savings contributions', color: t.savings }]} />
    </>
  )
}

export interface Slice { id: string; label: string; cents: number; color: string }

/** B. Spending by category (donut) with a labelled legend that doubles as the table. */
export function ExpenseDonut({ slices }: { slices: Slice[] }) {
  const t = useChartTheme()
  const total = slices.reduce((s, x) => s + x.cents, 0)
  if (!total) return <ChartEmpty />
  const Tip = ({ active, payload }: TipProps) => {
    if (!active || !payload?.length) return null
    const s = payload[0].payload as unknown as Slice
    return <TooltipBox title={s.label} rows={[{ label: 'Amount', value: formatUSD(s.cents), color: s.color }, { label: 'Share', value: `${((s.cents / total) * 100).toFixed(1)}%` }]} />
  }
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative h-[200px] w-[200px] shrink-0">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={slices} dataKey="cents" nameKey="label" innerRadius={62} outerRadius={92} paddingAngle={1} stroke={t.surface} strokeWidth={2} isAnimationActive={false}>
              {slices.map((s) => <Cell key={s.id} fill={s.color} />)}
            </Pie>
            <Tooltip content={<Tip />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xs text-muted-foreground">Total</span>
          <span className="tabular text-lg font-bold">{formatUSD(total)}</span>
        </div>
      </div>
      <ul className="w-full space-y-1.5 text-sm">
        {slices.map((s) => (
          <li key={s.id} className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
            <span className="min-w-0 flex-1 truncate">{s.label}</span>
            <span className="tabular font-medium">{formatAmount(s.cents)}</span>
            <span className="tabular w-12 text-right text-muted-foreground">{((s.cents / total) * 100).toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** C. Monthly expenses over time with the average as a reference line. */
export function MonthlyTrendChart({ rows }: { rows: MonthRow[] }) {
  const { t, grid, xProps, yProps } = useAxes()
  const withData = rows.filter((r) => r.expenses > 0)
  if (!withData.length) return <ChartEmpty />
  const avg = withData.reduce((s, r) => s + r.expenses, 0) / withData.length
  // Months without any expense records are gaps, not $0 points (same rule as the statistics).
  const data = rows.map((r, i) => ({ label: r.label, expenses: r.expenses > 0 ? dollars(r.expenses) : null, raw: r, prev: rows[i - 1]?.expenses }))
  const Tip = ({ active, payload }: TipProps) => {
    if (!active || !payload?.length) return null
    const p = payload[0].payload as { raw: MonthRow; prev?: number }
    const change = p.prev ? ((p.raw.expenses - p.prev) / p.prev) * 100 : null
    return <TooltipBox title={p.raw.label} rows={[
      { label: 'Expenses', value: formatUSD(p.raw.expenses), color: t.expense },
      { label: 'vs previous month', value: change === null ? 'N/A' : `${change >= 0 ? '+' : ''}${change.toFixed(1)}%` },
    ]} />
  }
  return (
    <div className="h-[240px]">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 16, right: 12, left: 0, bottom: 0 }}>
          {grid}
          <XAxis {...xProps} />
          <YAxis {...yProps} />
          <Tooltip content={<Tip />} cursor={{ stroke: t.axis, strokeWidth: 1 }} />
          <ReferenceLine y={dollars(avg)} stroke={t.text} strokeWidth={1.5} strokeDasharray="6 4"
            label={{ value: `Avg ${formatUSD(Math.round(avg))}`, position: 'insideTopRight', fill: t.text, fontSize: 11 }} />
          <Line type="linear" connectNulls dataKey="expenses" stroke={t.expense} strokeWidth={2} dot={{ r: 4, fill: t.expense, stroke: t.surface, strokeWidth: 2 }} activeDot={{ r: 6, stroke: t.surface, strokeWidth: 2 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

/** D. Savings balance at the end of each month. */
export function SavingsTrendChart({ rows }: { rows: MonthRow[] }) {
  const { t, grid, xProps, yProps } = useAxes()
  if (!rows.some((r) => r.savingsBalance || r.contributions || r.withdrawals)) return <ChartEmpty message="No savings recorded yet." />
  // Before the first savings record the balance is shown as a gap, not $0.
  const first = rows.findIndex((r) => r.savingsBalance || r.contributions || r.withdrawals)
  const data = rows.map((r, i) => ({ label: r.label, balance: i < first ? null : dollars(r.savingsBalance), raw: r }))
  const Tip = ({ active, payload }: TipProps) => {
    if (!active || !payload?.length) return null
    const r = payload[0].payload.raw as MonthRow
    return <TooltipBox title={r.label} rows={[
      { label: 'Balance', value: formatUSD(r.savingsBalance), color: t.savings },
      { label: 'Contributions', value: formatUSD(r.contributions) },
      { label: 'Withdrawals', value: formatUSD(r.withdrawals) },
    ]} />
  }
  return (
    <div className="h-[240px]">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="savFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={t.savings} stopOpacity={0.25} />
              <stop offset="100%" stopColor={t.savings} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          {grid}
          <XAxis {...xProps} />
          <YAxis {...yProps} />
          <Tooltip content={<Tip />} cursor={{ stroke: t.axis, strokeWidth: 1 }} />
          <Area type="linear" dataKey="balance" stroke={t.savings} strokeWidth={2} fill="url(#savFill)" dot={{ r: 3.5, fill: t.savings, stroke: t.surface, strokeWidth: 2 }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/** E. Top categories as ranked bars, values labelled outside the bar. */
export function TopCategories({ cats, nameOf }: { cats: CategoryStat[]; nameOf: (id: string) => string }) {
  const t = useChartTheme()
  if (!cats.length) return <ChartEmpty />
  const max = cats[0].total
  return (
    <ol className="space-y-3">
      {cats.map((c, i) => (
        <li key={c.categoryId}>
          <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
            <span className="truncate"><span className="mr-1.5 text-muted-foreground">{i + 1}.</span>{nameOf(c.categoryId)}</span>
            <span className="tabular shrink-0"><span className="font-medium">{formatUSD(c.total)}</span> <span className="text-muted-foreground">· {c.share.toFixed(1)}%</span></span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-muted">
            <div className="h-2.5 rounded-full" style={{ width: `${Math.max(2, (c.total / max) * 100)}%`, background: t.expense }} />
          </div>
        </li>
      ))}
    </ol>
  )
}

/** F. Actual vs budget for the month, overall first, then categories that have a budget. */
export function BudgetUtilization({ overall, effectiveTotal, lines, nameOf }: { overall: BudgetLine; effectiveTotal: number | null; lines: BudgetLine[]; nameOf: (id: string) => string }) {
  const withBudget = lines.filter((l) => l.budget !== null).sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0))
  if (effectiveTotal === null && !withBudget.length) return null
  const topPct = effectiveTotal === null ? null : effectiveTotal === 0 ? (overall.spent > 0 ? Infinity : 0) : (overall.spent / effectiveTotal) * 100
  const top: BudgetLine = overall.budget !== null ? overall : { ...overall, budget: effectiveTotal, remaining: effectiveTotal === null ? null : effectiveTotal - overall.spent, pct: topPct, status: budgetStatus(topPct) }
  const rows = [{ name: overall.budget !== null ? 'Overall limit' : 'All category budgets', line: top }, ...withBudget.map((l) => ({ name: nameOf(l.categoryId!), line: l }))]
  return (
    <ul className="space-y-3">
      {rows.map(({ name, line }) => (
        <li key={name}>
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span className="font-medium">{name}</span>
            <span className="tabular text-muted-foreground">{formatUSD(line.spent)} of {line.budget === null ? '—' : formatUSD(line.budget)} · <span className="text-foreground">{formatUtilization(line.pct)}</span></span>
          </div>
          <UtilizationBar line={line} />
          <div className="mt-1 flex justify-between text-xs text-muted-foreground">
            <StatusBadge status={line.status} />
            {line.remaining !== null && <span className="tabular">{line.remaining >= 0 ? `${formatUSD(line.remaining)} left` : `${formatUSD(-line.remaining)} over`}</span>}
          </div>
        </li>
      ))}
    </ul>
  )
}
