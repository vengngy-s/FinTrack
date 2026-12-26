import * as React from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownCircle, ArrowUpCircle, Percent, PiggyBank, Plus, Target, Wallet } from 'lucide-react'
import { ExpenseDialog } from './MoneyOutPage'
import { Button } from '@/components/ui/button'
import { Alert } from '@/components/ui/misc'
import { TBody, TD, TH, THead, TR, Table } from '@/components/ui/table'
import { LoadingRows, PageHeader, StatCard } from '@/components/common'
import { ChartCard, ChartEmpty } from '@/components/charts/ChartCard'
import { BudgetUtilization, ExpenseDonut, IncomeExpenseChart, MonthlyTrendChart, SavingsTrendChart, TopCategories, type Slice } from '@/components/charts/Charts'
import { PeriodFilter, type PeriodValue } from '@/components/PeriodFilter'
import { useAuth } from '@/contexts/AuthContext'
import { useCategories } from '@/contexts/CategoriesContext'
import { useChartTheme } from '@/hooks/useChartTheme'
import { useFinanceData, usePersistentState } from '@/hooks/useFinanceData'
import { balancesAsOf, budgetLines, categoryStats, monthlySeries, savingsRate, totals, trendMonths, type CategoryStat } from '@/lib/analytics'
import { formatDate, MONTH_NAMES, monthEnd, monthStart, parseISO, todayISO } from '@/lib/dates'
import { formatPercent } from '@/lib/finance'
import { formatAmount, formatUSD } from '@/lib/money'
import { PRESETS, presetRange } from '@/lib/periods'

const defaultPeriod = (): PeriodValue => {
  const t = parseISO(todayISO())
  return { preset: 'this_month', custom: { from: monthStart(t.y, t.m), to: monthEnd(t.y, t.m) } }
}

export default function DashboardPage() {
  const { profile, dateFormat } = useAuth()
  const { expense: categories, expenseName } = useCategories()
  const theme = useChartTheme()
  const { data, budgets, error, reload } = useFinanceData()
  const [adding, setAdding] = React.useState(false)
  const [period, setPeriod] = usePersistentState<PeriodValue>('mf-dashboard-period', defaultPeriod())

  const earliest = React.useMemo(() => {
    if (!data) return undefined
    const all = [...data.income, ...data.expenses, ...data.savings].map((x) => x.date)
    return all.length ? all.reduce((a, b) => (a < b ? a : b)) : undefined
  }, [data])
  const range = presetRange(period.preset, todayISO(), period.custom, earliest)
  const label = period.preset === 'custom' ? `${formatDate(range.from, dateFormat)} – ${formatDate(range.to, dateFormat)}` : PRESETS.find((p) => p.id === period.preset)!.label

  const view = React.useMemo(() => {
    if (!data) return null
    const t = totals(data, range)
    const end = range.to < todayISO() ? range.to : todayISO() < range.from ? range.to : todayISO()
    const bal = balancesAsOf(data, end)
    const months = monthlySeries(data, trendMonths(range))
    const cats = categoryStats(data.expenses.filter((x) => x.date >= range.from && x.date <= range.to))
    // Budget month: the current month if it is inside the period, otherwise the period's last month.
    const bm = parseISO(end)
    const b = budgetLines(data.expenses, budgets, bm.y, bm.m, categories.filter((c) => c.is_active).map((c) => c.id))
    return { t, bal, end, months, cats, budget: b, budgetMonth: `${MONTH_NAMES[bm.m - 1]} ${bm.y}` }
  }, [data, budgets, range.from, range.to, categories]) // eslint-disable-line react-hooks/exhaustive-deps

  // Stable colours: the 7 biggest categories over ALL time keep their colour whatever period is chosen.
  const colorOf = React.useMemo(() => {
    const m = new Map<string, string>()
    if (data) categoryStats(data.expenses).slice(0, 7).forEach((c, i) => m.set(c.categoryId, theme.series[i]))
    return m
  }, [data, theme.series])

  const slices: Slice[] = React.useMemo(() => {
    if (!view) return []
    const main: Slice[] = [], rest: CategoryStat[] = []
    for (const c of view.cats) (colorOf.has(c.categoryId) ? main.push({ id: c.categoryId, label: expenseName(c.categoryId), cents: c.total, color: colorOf.get(c.categoryId)! }) : rest.push(c))
    const other = rest.reduce((s, c) => s + c.total, 0)
    return other ? [...main, { id: 'other', label: `Other (${rest.length})`, cents: other, color: theme.other }] : main
  }, [view, colorOf, expenseName, theme.other])

  const firstName = profile?.full_name?.split(' ')[0]
  const remaining = view && view.budget.effectiveTotal !== null ? view.budget.effectiveTotal - view.budget.overall.spent : null

  return (
    <>
      <PageHeader title={firstName ? `Hello, ${firstName}` : 'Dashboard'} description={`Your finances for ${label.toLowerCase().startsWith('custom') ? 'the chosen period' : label.toLowerCase()} · USD`}
        actions={<>
          <PeriodFilter value={period} onChange={setPeriod} />
          <Button onClick={() => setAdding(true)}><Plus /> Add expense</Button>
        </>} />
      {error && <Alert variant="error" className="mb-4">{error}</Alert>}
      {!view ? (!error && <LoadingRows />) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
            <StatCard label="Total Income" value={formatUSD(view.t.income)} icon={ArrowDownCircle} tone="green" hint={label} />
            <StatCard label="Total Expenses" value={formatUSD(view.t.expenses)} icon={ArrowUpCircle} tone="red" hint={label} />
            <StatCard label="Total Savings" value={formatUSD(view.bal.savings)} icon={PiggyBank} tone="blue"
              hint={`Balance on ${formatDate(view.end, dateFormat)} · +${formatUSD(view.t.contributions)} this period`} />
            <StatCard label="Available Balance" value={formatUSD(view.bal.available)} icon={Wallet} hint={`On ${formatDate(view.end, dateFormat)}`} />
            <StatCard label="Savings Rate" value={formatPercent(savingsRate(view.t))} icon={Percent} hint="Savings contributions ÷ income" />
            <StatCard label="Remaining Monthly Budget" value={remaining === null ? 'Not set' : remaining < 0 ? `-${formatUSD(-remaining)}` : formatUSD(remaining)} icon={Target}
              tone={remaining !== null && remaining < 0 ? 'red' : 'default'}
              hint={remaining === null ? `No budget for ${view.budgetMonth}` : `${view.budgetMonth} · ${formatUSD(view.budget.overall.spent)} of ${formatUSD(view.budget.effectiveTotal!)}`} />
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            <ChartCard title="Income vs. Expenses" subtitle={`Per month, with savings contributions · ${view.months[0].label} – ${view.months[view.months.length - 1].label}`}
              table={<MonthTable rows={view.months} cols={[['Income', 'income'], ['Expenses', 'expenses'], ['Savings', 'contributions']]} />}>
              <IncomeExpenseChart rows={view.months} />
            </ChartCard>
            <ChartCard title="Expense Distribution" subtitle={`Spending by category · ${label}`}>
              <ExpenseDonut slices={slices} />
            </ChartCard>
            <ChartCard title="Monthly Expense Trend" subtitle="Monthly spending compared with previous months"
              table={<MonthTable rows={view.months} cols={[['Expenses', 'expenses']]} withChange />}>
              <MonthlyTrendChart rows={view.months} />
            </ChartCard>
            <ChartCard title="Savings Trend" subtitle="Savings balance at the end of each month"
              table={<MonthTable rows={view.months} cols={[['Contributions', 'contributions'], ['Withdrawals', 'withdrawals'], ['Balance', 'savingsBalance']]} />}>
              <SavingsTrendChart rows={view.months} />
            </ChartCard>
            <ChartCard title="Top 5 Expense Categories" subtitle={label}>
              <TopCategories cats={view.cats.slice(0, 5)} nameOf={expenseName} />
            </ChartCard>
            <ChartCard title="Budget Utilization" subtitle={view.budgetMonth} action={<Button asChild variant="link" size="sm"><Link to="/budget">Manage</Link></Button>}>
              {view.budget.effectiveTotal === null && !view.budget.categories.some((c) => c.budget !== null)
                ? <ChartEmpty message={`No budget set for ${view.budgetMonth}.`} />
                : <BudgetUtilization overall={view.budget.overall} effectiveTotal={view.budget.effectiveTotal} lines={view.budget.categories} nameOf={expenseName} />}
            </ChartCard>
          </div>
        </>
      )}

      {/* Quick add on phones: always within thumb reach */}
      <Button aria-label="Add expense" onClick={() => setAdding(true)}
        className="fixed bottom-5 right-5 z-30 h-14 w-14 rounded-full p-0 shadow-lg lg:hidden [&_svg]:size-6">
        <Plus />
      </Button>

      {adding && (
        <ExpenseDialog
          entry={null}
          onClose={() => setAdding(false)}
          onSaved={(again) => { if (!again) setAdding(false); void reload() }}
        />
      )}
    </>
  )
}

function MonthTable({ rows, cols, withChange }: { rows: ReturnType<typeof monthlySeries>; cols: [string, 'income' | 'expenses' | 'contributions' | 'withdrawals' | 'savingsBalance'][]; withChange?: boolean }) {
  return (
    <Table>
      <THead><TR><TH>Month</TH>{cols.map(([l]) => <TH key={l} className="text-right">{l} ($)</TH>)}{withChange && <TH className="text-right">Change</TH>}</TR></THead>
      <TBody>
        {rows.map((r, i) => {
          const prev = rows[i - 1]?.expenses
          return (
            <TR key={r.month}>
              <TD>{r.label}</TD>
              {cols.map(([l, k]) => <TD key={l} className="tabular text-right">{formatAmount(r[k])}</TD>)}
              {withChange && <TD className="tabular text-right text-muted-foreground">{prev ? `${r.expenses >= prev ? '+' : ''}${(((r.expenses - prev) / prev) * 100).toFixed(1)}%` : 'N/A'}</TD>}
            </TR>
          )
        })}
      </TBody>
    </Table>
  )
}
