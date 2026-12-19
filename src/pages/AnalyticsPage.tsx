import * as React from 'react'
import { ArrowDown, ArrowUp, CalendarDays, Lightbulb, Minus, Percent, PiggyBank, Scale, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input, Label } from '@/components/ui/input'
import { Alert, Tabs } from '@/components/ui/misc'
import { TBody, TD, TH, THead, TR, Table } from '@/components/ui/table'
import { LoadingRows, PageHeader, StatCard } from '@/components/common'
import { PeriodFilter, type PeriodValue } from '@/components/PeriodFilter'
import { useAuth } from '@/contexts/AuthContext'
import { useCategories } from '@/contexts/CategoriesContext'
import { useChartTheme } from '@/hooks/useChartTheme'
import { useFinanceData, usePersistentState } from '@/hooks/useFinanceData'
import { budgetLines, categoryStats, compare, descriptiveTable, groupTotals, insights, performance, totals, type Comparison, type FinanceData } from '@/lib/analytics'
import { MONTH_NAMES, formatDate, monthEnd, monthStart, parseISO, todayISO } from '@/lib/dates'
import { formatPercent } from '@/lib/finance'
import { formatUSD } from '@/lib/money'
import { comparePeriods, PRESETS, presetRange, previousRange, type CompareMode, type Range } from '@/lib/periods'
import type { Describe } from '@/lib/stats'
import { cn } from '@/lib/utils'

const usd = (c: number | null | undefined) => (c === null || c === undefined ? 'N/A' : formatUSD(Math.round(c)))
/** Exact to the cent for means/medians/quartiles that can fall between cents. */
const usd2 = (c: number | null | undefined) => (c === null || c === undefined ? 'N/A' : `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)
const variance = (v: number | null) => (v === null ? 'N/A' : (v / 10000).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))

const defaultPeriod = (): PeriodValue => {
  const t = parseISO(todayISO())
  return { preset: 'this_year', custom: { from: monthStart(t.y, t.m), to: monthEnd(t.y, t.m) } }
}

export default function AnalyticsPage() {
  const { dateFormat } = useAuth()
  const { expense: categories, expenseName } = useCategories()
  const { data, budgets, error } = useFinanceData()
  const [period, setPeriod] = usePersistentState<PeriodValue>('mf-analytics-period', defaultPeriod())

  const earliest = React.useMemo(() => {
    if (!data) return undefined
    const all = [...data.income, ...data.expenses, ...data.savings].map((x) => x.date)
    return all.length ? all.reduce((a, b) => (a < b ? a : b)) : undefined
  }, [data])
  const range = presetRange(period.preset, todayISO(), period.custom, earliest)
  const label = period.preset === 'custom' ? `${formatDate(range.from, dateFormat)} – ${formatDate(range.to, dateFormat)}` : PRESETS.find((p) => p.id === period.preset)!.label

  if (error) return <><PageHeader title="Financial Analytics" /><Alert variant="error">{error}</Alert></>
  if (!data) return <><PageHeader title="Financial Analytics" /><LoadingRows /></>

  const perf = performance(data, range)
  const rows = descriptiveTable(data, range)
  const cats = categoryStats(data.expenses.filter((x) => x.date >= range.from && x.date <= range.to))
  const t = parseISO(todayISO())
  const bl = budgetLines(data.expenses, budgets, t.y, t.m, categories.map((c) => c.id))
  const ins = insights(data, range, expenseName, { lines: [bl.overall, ...bl.categories], monthLabel: MONTH_NAMES[t.m - 1] })
  const prev = previousRange(range)

  return (
    <>
      <PageHeader title="Financial Analytics" description={`Descriptive statistics and trends for ${label} · ${formatDate(range.from, dateFormat)} – ${formatDate(range.to, dateFormat)} · USD`}
        actions={<PeriodFilter value={period} onChange={setPeriod} />} />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Financial performance</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total income" value={usd(perf.totals.income)} icon={TrendingUp} tone="green" />
          <StatCard label="Total expenses" value={usd(perf.totals.expenses)} icon={TrendingDown} tone="red" />
          <StatCard label="Savings contributions" value={usd(perf.totals.contributions)} icon={PiggyBank} tone="blue" hint={`Withdrawals ${usd(perf.totals.withdrawals)}`} />
          <StatCard label="Current savings balance" value={usd(perf.savingsBalance)} icon={PiggyBank} hint={`On ${formatDate(range.to < todayISO() ? range.to : todayISO(), dateFormat)}`} />
          <StatCard label="Available balance" value={usd(perf.availableBalance)} icon={Wallet} hint={`At the end of the period`} />
          <StatCard label="Average daily expenses" value={usd2(perf.avgDailySpendingDay)} icon={CalendarDays}
            hint={perf.avgDailyCalendar === null ? 'Per day with spending' : `Per day with spending (${perf.spendingDays} days) · ${usd2(perf.avgDailyCalendar)} per calendar day`} />
          <StatCard label="Average monthly expenses" value={usd2(perf.avgMonthly)} icon={CalendarDays} hint="Mean of monthly totals (months with spending)" />
          <StatCard label="Savings rate" value={formatPercent(perf.savingsRate)} icon={Percent} hint="Contributions ÷ income" />
          <StatCard label="Highest spending day" value={perf.highestDay ? usd(perf.highestDay.cents) : 'N/A'} icon={ArrowUp} hint={perf.highestDay ? formatDate(perf.highestDay.date, dateFormat) : undefined} />
          <StatCard label="Lowest spending day" value={perf.lowestDay ? usd(perf.lowestDay.cents) : 'N/A'} icon={ArrowDown} hint={perf.lowestDay ? `${formatDate(perf.lowestDay.date, dateFormat)} · days with spending only` : undefined} />
          <StatCard label="Expense-to-income ratio" value={formatPercent(perf.expenseToIncome)} icon={Scale} hint="Expenses ÷ income" />
        </div>
      </section>

      <Card className="mt-5">
        <CardHeader><CardTitle className="flex items-center gap-2"><Lightbulb className="h-4 w-4 text-primary" /> Insights</CardTitle><CardDescription>Generated only from your own records. Compared with the previous period ({formatDate(prev.from, dateFormat)} – {formatDate(prev.to, dateFormat)}).</CardDescription></CardHeader>
        <CardContent>
          {ins.length ? <ul className="list-disc space-y-1.5 pl-5 text-sm">{ins.map((s) => <li key={s}>{s}</li>)}</ul>
            : <p className="text-sm text-muted-foreground">Not enough data in this period for insights yet.</p>}
        </CardContent>
      </Card>

      <Card className="mt-5">
        <CardHeader>
          <CardTitle>Descriptive statistics</CardTitle>
          <CardDescription>Each row uses its own observation unit (shown under its name). Days and months without records are not counted as $0. Quartiles: linear interpolation (Excel QUARTILE.INC). Variance and standard deviation: sample (n − 1); N/A for a single observation.</CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          <StatsTable rows={rows.map((r) => ({ key: r.key, label: r.label, unit: r.unit, s: r.stats }))} />
        </CardContent>
      </Card>

      <Card className="mt-5">
        <CardHeader><CardTitle>Expense category analysis</CardTitle><CardDescription>Ranked from highest to lowest spending. Observation unit: one category amount in a record (a transaction).</CardDescription></CardHeader>
        <CardContent className="px-0 pb-2">
          {cats.length === 0 ? <p className="px-5 pb-4 text-sm text-muted-foreground">No expenses in this period.</p> : (
            <>
              <CategoryTable cats={cats} nameOf={expenseName} />
              <details className="mt-2 px-5 pb-3">
                <summary className="cursor-pointer text-sm font-medium text-primary">Show full statistics per category</summary>
                <div className="-mx-5 mt-3"><StatsTable rows={cats.map((c) => ({ key: c.categoryId, label: expenseName(c.categoryId), unit: 'Transactions', s: c.stats }))} /></div>
              </details>
            </>
          )}
        </CardContent>
      </Card>

      <PeriodComparison data={data} nameOf={expenseName} />
    </>
  )
}

function StatsTable({ rows }: { rows: { key: string; label: string; unit: string; s: Describe }[] }) {
  const cols: [string, (s: Describe) => string][] = [
    ['Count', (s) => String(s.count)], ['Sum', (s) => usd2(s.sum)], ['Mean', (s) => usd2(s.mean)], ['Median', (s) => usd2(s.median)],
    ['Min', (s) => usd2(s.min)], ['Max', (s) => usd2(s.max)], ['Range', (s) => usd2(s.range)], ['Variance ($²)', (s) => variance(s.variance)],
    ['Std. dev.', (s) => usd2(s.sd)], ['Q1', (s) => usd2(s.q1)], ['Q2', (s) => usd2(s.q2)], ['Q3', (s) => usd2(s.q3)], ['IQR', (s) => usd2(s.iqr)],
  ]
  return (
    <Table>
      <THead><TR><TH className="sticky left-0 z-[1] min-w-[180px] bg-muted pl-5">Measure</TH>{cols.map(([h]) => <TH key={h} className="text-right">{h}</TH>)}</TR></THead>
      <TBody>
        {rows.map((r) => (
          <TR key={r.key} className="group">
            <TD className="sticky left-0 z-[1] bg-card pl-5 group-hover:bg-muted"><div className="font-medium">{r.label}</div><div className="text-xs text-muted-foreground">{r.unit}</div></TD>
            {cols.map(([h, f]) => <TD key={h} className={cn('tabular text-right', r.s.count === 0 && 'text-muted-foreground')}>{r.s.count === 0 && h !== 'Count' ? '—' : f(r.s)}</TD>)}
          </TR>
        ))}
      </TBody>
    </Table>
  )
}

function CategoryTable({ cats, nameOf }: { cats: ReturnType<typeof categoryStats>; nameOf: (id: string) => string }) {
  const t = useChartTheme()
  return (
    <Table>
      <THead><TR><TH className="pl-5">#</TH><TH>Category</TH><TH className="text-right">Total</TH><TH className="text-right">Transactions</TH><TH className="text-right">Average</TH><TH className="text-right">Median</TH><TH className="text-right">Min</TH><TH className="text-right">Max</TH><TH className="min-w-[160px]">% of expenses</TH></TR></THead>
      <TBody>
        {cats.map((c, i) => (
          <TR key={c.categoryId}>
            <TD className="pl-5 text-muted-foreground">{i + 1}</TD>
            <TD className="font-medium">{nameOf(c.categoryId)}</TD>
            <TD className="tabular text-right font-medium">{usd2(c.total)}</TD>
            <TD className="tabular text-right">{c.count}</TD>
            <TD className="tabular text-right">{usd2(c.stats.mean)}</TD>
            <TD className="tabular text-right">{usd2(c.stats.median)}</TD>
            <TD className="tabular text-right">{usd2(c.stats.min)}</TD>
            <TD className="tabular text-right">{usd2(c.stats.max)}</TD>
            <TD>
              <div className="flex items-center gap-2">
                <div className="h-2 flex-1 rounded-full bg-muted"><div className="h-2 rounded-full" style={{ width: `${Math.max(1, c.share)}%`, background: t.expense }} /></div>
                <span className="tabular w-12 text-right text-xs">{c.share.toFixed(1)}%</span>
              </div>
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  )
}

function PeriodComparison({ data, nameOf }: { data: FinanceData; nameOf: (id: string) => string }) {
  const { dateFormat } = useAuth()
  const [mode, setMode] = React.useState<CompareMode>('month')
  const t = parseISO(todayISO())
  const [a, setA] = React.useState<Range>({ from: monthStart(t.y, t.m), to: monthEnd(t.y, t.m) })
  const [b, setB] = React.useState<Range>(previousRange({ from: monthStart(t.y, t.m), to: monthEnd(t.y, t.m) }))
  const p = comparePeriods(mode, todayISO(), a, b)
  const tc = totals(data, p.current), tp = totals(data, p.previous)
  const expIn = (r: Range) => data.expenses.filter((x) => x.date >= r.from && x.date <= r.to)
  const days = (r: Range) => groupTotals(expIn(r), 10).size
  const avgDay = (tot: number, n: number) => (n ? Math.round(tot / n) : 0)
  const main: (Comparison & { goodWhenUp: boolean })[] = [
    { ...compare('Income', tp.income, tc.income), goodWhenUp: true },
    { ...compare('Expenses', tp.expenses, tc.expenses), goodWhenUp: false },
    { ...compare('Savings contributions', tp.contributions, tc.contributions), goodWhenUp: true },
    { ...compare('Average daily spending (days with spending)', avgDay(tp.expenses, days(p.previous)), avgDay(tc.expenses, days(p.current))), goodWhenUp: false },
  ]
  const catCur = new Map(categoryStats(expIn(p.current)).map((c) => [c.categoryId, c.total]))
  const catPrev = new Map(categoryStats(expIn(p.previous)).map((c) => [c.categoryId, c.total]))
  const catRows = [...new Set([...catCur.keys(), ...catPrev.keys()])]
    .map((id) => ({ ...compare(nameOf(id), catPrev.get(id) ?? 0, catCur.get(id) ?? 0), goodWhenUp: false }))
    .sort((x, y) => Math.abs(y.change) - Math.abs(x.change))

  return (
    <Card className="mt-5">
      <CardHeader>
        <CardTitle>Period comparison</CardTitle>
        <CardDescription>{p.currentLabel} ({formatDate(p.current.from, dateFormat)} – {formatDate(p.current.to, dateFormat)}) vs {p.previousLabel} ({formatDate(p.previous.from, dateFormat)} – {formatDate(p.previous.to, dateFormat)}). Percentage change is N/A when the earlier period is $0.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 px-0 pb-2">
        <div className="flex flex-col gap-3 px-5 lg:flex-row lg:items-end">
          <Tabs value={mode} onChange={setMode} options={[{ value: 'month', label: 'This vs last month' }, { value: 'quarter', label: 'Quarter' }, { value: 'year', label: 'Year' }, { value: 'custom', label: 'Custom' }]} />
          {mode === 'custom' && (
            <div className="grid gap-2 sm:grid-cols-2">
              <RangeInputs label="Period A" value={a} onChange={setA} />
              <RangeInputs label="Period B (compared with)" value={b} onChange={setB} />
            </div>
          )}
        </div>
        <CompareTable rows={main} before={p.previousLabel} after={p.currentLabel} />
        {catRows.length > 0 && (
          <>
            <p className="px-5 pt-2 text-sm font-medium">Spending by category</p>
            <CompareTable rows={catRows} before={p.previousLabel} after={p.currentLabel} />
          </>
        )}
      </CardContent>
    </Card>
  )
}

function RangeInputs({ label, value, onChange }: { label: string; value: Range; onChange: (r: Range) => void }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <div className="flex items-center gap-1.5">
        <Input type="date" aria-label={`${label} from`} value={value.from} max={value.to} onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })} />
        <span className="text-xs text-muted-foreground">to</span>
        <Input type="date" aria-label={`${label} to`} value={value.to} min={value.from} onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })} />
      </div>
    </div>
  )
}

function CompareTable({ rows, before, after }: { rows: (Comparison & { goodWhenUp: boolean })[]; before: string; after: string }) {
  return (
    <Table>
      <THead><TR><TH className="pl-5">Measure</TH><TH className="text-right">{before}</TH><TH className="text-right">{after}</TH><TH className="text-right">Change</TH><TH className="text-right">% change</TH><TH>Direction</TH></TR></THead>
      <TBody>
        {rows.map((r) => {
          const up = r.change > 0, down = r.change < 0
          const good = (up && r.goodWhenUp) || (down && !r.goodWhenUp)
          const Icon = up ? ArrowUp : down ? ArrowDown : Minus
          return (
            <TR key={r.label}>
              <TD className="pl-5 font-medium">{r.label}</TD>
              <TD className="tabular text-right">{usd(r.before)}</TD>
              <TD className="tabular text-right">{usd(r.after)}</TD>
              <TD className="tabular text-right">{r.change > 0 ? '+' : r.change < 0 ? '−' : ''}{usd(Math.abs(r.change))}</TD>
              <TD className="tabular text-right">{r.pct === null ? 'N/A' : `${r.pct > 0 ? '+' : ''}${r.pct.toFixed(1)}%`}</TD>
              <TD>
                <span className={cn('inline-flex items-center gap-1 text-xs font-medium', r.change === 0 ? 'text-muted-foreground' : good ? 'text-green-700' : 'text-red-700')}>
                  <Icon className="h-3.5 w-3.5" />{up ? 'Increase' : down ? 'Decrease' : 'No change'}
                </span>
              </TD>
            </TR>
          )
        })}
      </TBody>
    </Table>
  )
}
