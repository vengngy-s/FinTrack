// Pure calculations behind the Dashboard, Budget and Analytics pages.
// All money is integer cents. Savings transfers are never income or expenses.
import { addMonths, monthKey, monthLabel, monthStart, parseISO } from './dates'
import { budgetStatus, utilization, type BudgetStatus } from './budget'
import { dayCount, inRange, previousRange, type Range } from './periods'
import { describe, pctChange, type Describe } from './stats'

export interface IncomeItem { date: string; categoryId: string; cents: number }
export interface ExpenseItem { date: string; categoryId: string; entryId: string; cents: number }
export interface SavingsItem { date: string; type: 'contribution' | 'withdrawal'; cents: number }
export interface BudgetItem { year: number; month: number; categoryId: string | null; cents: number }

export interface FinanceData {
  income: IncomeItem[]
  expenses: ExpenseItem[]
  savings: SavingsItem[]
  openingCents: number
}

export interface Totals { income: number; expenses: number; contributions: number; withdrawals: number }

const sum = (xs: { cents: number }[]) => xs.reduce((t, x) => t + x.cents, 0)

export function totals(d: FinanceData, r: Range): Totals {
  const sv = d.savings.filter((s) => inRange(s.date, r))
  return {
    income: sum(d.income.filter((x) => inRange(x.date, r))),
    expenses: sum(d.expenses.filter((x) => inRange(x.date, r))),
    contributions: sum(sv.filter((s) => s.type === 'contribution')),
    withdrawals: sum(sv.filter((s) => s.type === 'withdrawal')),
  }
}

/** Savings balance and available balance at the end of `date` (everything up to and including it). */
export function balancesAsOf(d: FinanceData, date: string): { savings: number; available: number } {
  const upTo = { from: '0000-01-01', to: date }
  const t = totals(d, upTo)
  return {
    savings: t.contributions - t.withdrawals,
    available: d.openingCents + t.income - t.expenses - t.contributions + t.withdrawals,
  }
}

export const savingsRate = (t: Totals) => (t.income === 0 ? null : (t.contributions / t.income) * 100)
export const expenseToIncome = (t: Totals) => (t.income === 0 ? null : (t.expenses / t.income) * 100)

/** First-of-month keys ("2026-12") covering at least `minMonths` months and ending at the range's last month. */
export function trendMonths(r: Range, minMonths = 6): string[] {
  const a = parseISO(r.from), b = parseISO(r.to)
  const span = (b.y - a.y) * 12 + (b.m - a.m) + 1
  const n = Math.max(span, minMonths)
  const start = addMonths(b.y, b.m, -(n - 1))
  return Array.from({ length: n }, (_, i) => { const x = addMonths(start.y, start.m, i); return monthKey(monthStart(x.y, x.m)) })
}

export interface MonthRow { month: string; label: string; income: number; expenses: number; contributions: number; withdrawals: number; savingsBalance: number }

export function monthlySeries(d: FinanceData, months: string[]): MonthRow[] {
  const rows = new Map<string, MonthRow>(months.map((m) => [m, { month: m, label: monthLabel(m), income: 0, expenses: 0, contributions: 0, withdrawals: 0, savingsBalance: 0 }]))
  for (const x of d.income) rows.get(monthKey(x.date)) && (rows.get(monthKey(x.date))!.income += x.cents)
  for (const x of d.expenses) rows.get(monthKey(x.date)) && (rows.get(monthKey(x.date))!.expenses += x.cents)
  for (const s of d.savings) {
    const r = rows.get(monthKey(s.date))
    if (r) { if (s.type === 'contribution') r.contributions += s.cents; else r.withdrawals += s.cents }
  }
  // Savings balance at each month end includes everything before the window.
  const first = months[0] ? `${months[0]}-01` : '9999-12-31'
  let bal = d.savings.filter((s) => s.date < first).reduce((t, s) => t + (s.type === 'contribution' ? s.cents : -s.cents), 0)
  return months.map((m) => { const r = rows.get(m)!; bal += r.contributions - r.withdrawals; return { ...r, savingsBalance: bal } })
}

export interface CategoryStat {
  categoryId: string
  total: number
  count: number
  share: number // % of total expenses in the range
  stats: Describe // over individual transaction amounts
}

/** Per-category analysis, ranked from highest to lowest spending. */
export function categoryStats(expenses: ExpenseItem[]): CategoryStat[] {
  const by = new Map<string, number[]>()
  for (const x of expenses) by.set(x.categoryId, [...(by.get(x.categoryId) ?? []), x.cents])
  const grand = sum(expenses)
  return [...by.entries()]
    .map(([categoryId, amounts]) => {
      const st = describe(amounts)
      return { categoryId, total: st.sum, count: st.count, share: grand ? (st.sum / grand) * 100 : 0, stats: st }
    })
    .sort((a, b) => b.total - a.total)
}

export function groupTotals(expenses: ExpenseItem[], keyLen: 4 | 7 | 10): Map<string, number> {
  const m = new Map<string, number>()
  for (const x of expenses) { const k = x.date.slice(0, keyLen); m.set(k, (m.get(k) ?? 0) + x.cents) }
  return m
}

export interface StatRow { key: string; label: string; unit: string; stats: Describe }

/** The descriptive-statistics table. Days/months without records are NOT counted as $0 observations. */
export function descriptiveTable(d: FinanceData, r: Range): StatRow[] {
  const exp = d.expenses.filter((x) => inRange(x.date, r))
  const inc = d.income.filter((x) => inRange(x.date, r))
  const entryTotals = new Map<string, number>()
  for (const x of exp) entryTotals.set(x.entryId, (entryTotals.get(x.entryId) ?? 0) + x.cents)
  return [
    { key: 'tx', label: 'Expense transactions', unit: 'One category amount in a record', stats: describe(exp.map((x) => x.cents)) },
    { key: 'records', label: 'Expense records', unit: 'One saved record (a row of the expense table)', stats: describe([...entryTotals.values()]) },
    { key: 'daily', label: 'Daily spending', unit: 'Total per day, days with spending only', stats: describe([...groupTotals(exp, 10).values()]) },
    { key: 'monthly', label: 'Monthly spending', unit: 'Total per month, months with spending only', stats: describe([...groupTotals(exp, 7).values()]) },
    { key: 'yearly', label: 'Yearly spending', unit: 'Total per year, years with spending only', stats: describe([...groupTotals(exp, 4).values()]) },
    { key: 'income', label: 'Income', unit: 'One income record', stats: describe(inc.map((x) => x.cents)) },
  ]
}

export interface Performance {
  totals: Totals
  savingsBalance: number
  availableBalance: number
  avgDailySpendingDay: number | null
  avgDailyCalendar: number | null
  avgMonthly: number | null
  spendingDays: number
  calendarDays: number
  highestDay: { date: string; cents: number } | null
  lowestDay: { date: string; cents: number } | null
  savingsRate: number | null
  expenseToIncome: number | null
}

export function performance(d: FinanceData, r: Range): Performance {
  const t = totals(d, r)
  const exp = d.expenses.filter((x) => inRange(x.date, r))
  const days = [...groupTotals(exp, 10).entries()]
  const months = [...groupTotals(exp, 7).values()]
  const bal = balancesAsOf(d, r.to)
  const cal = dayCount(r)
  const sorted = days.slice().sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  return {
    totals: t,
    savingsBalance: bal.savings,
    availableBalance: bal.available,
    avgDailySpendingDay: days.length ? t.expenses / days.length : null,
    avgDailyCalendar: cal > 0 && exp.length ? t.expenses / cal : null,
    avgMonthly: months.length ? months.reduce((a, b) => a + b, 0) / months.length : null,
    spendingDays: days.length,
    calendarDays: cal,
    highestDay: sorted[0] ? { date: sorted[0][0], cents: sorted[0][1] } : null,
    lowestDay: sorted.length ? { date: sorted[sorted.length - 1][0], cents: sorted[sorted.length - 1][1] } : null,
    savingsRate: savingsRate(t),
    expenseToIncome: expenseToIncome(t),
  }
}

export interface BudgetLine { categoryId: string | null; budget: number | null; spent: number; remaining: number | null; pct: number | null; status: BudgetStatus }

/** Budget vs actual for one month. `categoryId: null` is the overall limit. */
export function budgetLines(expenses: ExpenseItem[], budgets: BudgetItem[], year: number, month: number, categoryIds: string[]): { overall: BudgetLine; categories: BudgetLine[]; effectiveTotal: number | null } {
  const key = `${year}-${String(month).padStart(2, '0')}`
  const monthExp = expenses.filter((x) => x.date.startsWith(key))
  const spentBy = new Map<string, number>()
  for (const x of monthExp) spentBy.set(x.categoryId, (spentBy.get(x.categoryId) ?? 0) + x.cents)
  const b = budgets.filter((x) => x.year === year && x.month === month)
  const line = (categoryId: string | null, spent: number): BudgetLine => {
    const bud = b.find((x) => x.categoryId === categoryId)?.cents ?? null
    const pct = utilization(spent, bud)
    return { categoryId, budget: bud, spent, remaining: bud === null ? null : bud - spent, pct, status: budgetStatus(pct) }
  }
  const total = sum(monthExp)
  const overall = line(null, total)
  const ids = new Set([...categoryIds, ...spentBy.keys(), ...b.filter((x) => x.categoryId).map((x) => x.categoryId!)])
  const categories = [...ids].map((id) => line(id, spentBy.get(id) ?? 0))
  const catBudgetSum = categories.reduce((t, c) => t + (c.budget ?? 0), 0)
  const hasCatBudgets = categories.some((c) => c.budget !== null)
  // The overall limit wins; otherwise the sum of category budgets stands in for it.
  const effectiveTotal = overall.budget ?? (hasCatBudgets ? catBudgetSum : null)
  return { overall, categories, effectiveTotal }
}

export interface Comparison { label: string; before: number; after: number; change: number; pct: number | null }

export function compare(label: string, before: number, after: number): Comparison {
  return { label, before, after, change: after - before, pct: pctChange(before, after) }
}

const money = (c: number) => `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/**
 * Plain-language observations generated only from the user's own data.
 * Each one is stated only when the numbers needed for it exist.
 */
export function insights(d: FinanceData, r: Range, nameOf: (id: string) => string, budget?: { lines: BudgetLine[]; monthLabel: string }): string[] {
  const out: string[] = []
  const cur = d.expenses.filter((x) => inRange(x.date, r))
  if (!cur.length && !d.income.some((x) => inRange(x.date, r))) return out
  const prevR = previousRange(r)
  const prev = d.expenses.filter((x) => inRange(x.date, prevR))
  const cats = categoryStats(cur)

  if (cats[0]) out.push(`Your highest expense category is ${nameOf(cats[0].categoryId)}, at ${money(cats[0].total)} (${cats[0].share.toFixed(1)}% of your spending).`)
  if (cats[1] && cats[1].share >= 10) out.push(`${nameOf(cats[1].categoryId)} spending represents ${cats[1].share.toFixed(1)}% of total expenses.`)

  const curDays = groupTotals(cur, 10), prevDays = groupTotals(prev, 10)
  if (curDays.size && prevDays.size) {
    const a = sum(prev) / prevDays.size, b = sum(cur) / curDays.size
    const p = pctChange(a, b)
    if (p !== null && Math.abs(p) >= 1) out.push(`Your average daily spending ${b > a ? 'increased' : 'decreased'} by ${Math.abs(p).toFixed(0)}% compared with the previous period (${money(Math.round(a))} → ${money(Math.round(b))} per spending day).`)
  }

  if (prev.length) {
    const prevBy = new Map(categoryStats(prev).map((c) => [c.categoryId, c.total]))
    let best: { id: string; diff: number } | null = null
    for (const c of cats) {
      const diff = c.total - (prevBy.get(c.categoryId) ?? 0)
      if (prevBy.has(c.categoryId) && diff > 100 && (!best || diff > best.diff)) best = { id: c.categoryId, diff }
    }
    if (best) out.push(`You spent ${money(best.diff)} more on ${nameOf(best.id)} than in the previous period.`)
  }

  const tCur = totals(d, r), tPrev = totals(d, prevR)
  const sCur = savingsRate(tCur), sPrev = savingsRate(tPrev)
  if (sCur !== null && sPrev !== null && Math.abs(sCur - sPrev) >= 0.5) {
    out.push(`Your savings rate ${sCur > sPrev ? 'improved' : 'dropped'} from ${sPrev.toFixed(1)}% to ${sCur.toFixed(1)}% compared with the previous period.`)
  }
  if (tCur.income > 0 && tCur.expenses > tCur.income) out.push(`You spent ${money(tCur.expenses - tCur.income)} more than you earned in this period.`)

  if (budget) {
    const flagged = budget.lines.filter((l) => l.status === 'exceeded' || l.status === 'almost' || l.status === 'approaching')
      .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0))
    for (const l of flagged.slice(0, 3)) {
      const name = l.categoryId ? `${nameOf(l.categoryId)} budget` : 'overall budget'
      const pct = Number.isFinite(l.pct!) ? `${l.pct!.toFixed(0)}%` : 'over 100%'
      out.push(l.status === 'exceeded'
        ? `You have exceeded your ${budget.monthLabel} ${name} (${pct} used).`
        : `You are ${l.status === 'almost' ? 'close to' : 'approaching'} your ${budget.monthLabel} ${name} (${pct} used).`)
    }
  }
  return out
}
