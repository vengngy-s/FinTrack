// Fetches the data and downloads Excel files. Loaded only when the user exports.
import * as api from '@/lib/api'
import type { Category, Profile } from '@/lib/types'
import type { Range } from '@/lib/periods'
import { addSheet, analyticsSheet, budgetSheet, downloadWorkbook, expenseSheet, incomeSheet, newWorkbook, rangeTitle, savingsSheet, summarySheet } from '@/lib/excel/export'
import { todayISO, type DateFormat } from '@/lib/dates'

export type ExportKind = 'full' | 'expenses_all' | 'expenses_month' | 'expenses_year' | 'income' | 'savings' | 'budgets' | 'analytics'

interface Ctx { profile: Profile | null; expenseCats: Category[]; incomeCats: Category[]; dateFormat: DateFormat }

const nameFrom = (cats: Category[]) => (id: string) => cats.find((c) => c.id === id)?.name ?? 'Unknown'
const allTime = async (): Promise<Range> => {
  const d = await api.loadFinanceData(0)
  const dates = [...d.income, ...d.expenses, ...d.savings].map((x) => x.date).sort()
  return { from: dates[0] ?? todayISO(), to: dates[dates.length - 1] && dates[dates.length - 1] > todayISO() ? dates[dates.length - 1] : todayISO() }
}

/** Builds and downloads the chosen export. Returns the file name. */
export async function runExport(kind: ExportKind, ctx: Ctx, opts: { range?: Range; year?: number; month?: number } = {}): Promise<string> {
  const wb = newWorkbook()
  const stamp = todayISO()
  const expName = nameFrom(ctx.expenseCats)
  const incName = nameFrom(ctx.incomeCats)
  const fmt = ctx.dateFormat
  let file = `MyFinance_${stamp}.xlsx`

  if (kind === 'expenses_all' || kind === 'expenses_month' || kind === 'expenses_year') {
    let range: Range = { from: '1990-01-01', to: '2100-12-31' }
    if (kind === 'expenses_month' && opts.year && opts.month) {
      const m = String(opts.month).padStart(2, '0')
      range = { from: `${opts.year}-${m}-01`, to: `${opts.year}-${m}-31` }
      file = `MyFinance_Expenses_${opts.year}-${m}.xlsx`
    } else if (kind === 'expenses_year' && opts.year) {
      range = { from: `${opts.year}-01-01`, to: `${opts.year}-12-31` }
      file = `MyFinance_Expenses_${opts.year}.xlsx`
    } else file = `MyFinance_Expenses_all_${stamp}.xlsx`
    addSheet(wb, expenseSheet(await api.listExpenseEntries(range), ctx.expenseCats, fmt), 'Expenses')
  } else if (kind === 'income') {
    addSheet(wb, incomeSheet(await api.listIncome({ from: null, to: null }), incName, fmt), 'Income')
    file = `MyFinance_Income_${stamp}.xlsx`
  } else if (kind === 'savings') {
    addSheet(wb, savingsSheet(await api.listSavings(), fmt), 'Savings')
    file = `MyFinance_Savings_${stamp}.xlsx`
  } else if (kind === 'budgets') {
    const [b, d] = await Promise.all([api.listBudgets(), api.loadFinanceData(ctx.profile?.opening_balance)])
    addSheet(wb, budgetSheet(b, d, expName), 'Budgets')
    file = `MyFinance_Budgets_${stamp}.xlsx`
  } else {
    // Full report or analytics summary.
    const d = await api.loadFinanceData(ctx.profile?.opening_balance)
    const range = opts.range ?? (await allTime())
    const title = rangeTitle(range, fmt)
    addSheet(wb, summarySheet(d, range, expName, title), 'Summary')
    addSheet(wb, analyticsSheet(d, range, expName, title), 'Analytics')
    if (kind === 'full') {
      const [entries, income, savings, budgets] = await Promise.all([
        api.listExpenseEntries({ from: null, to: null }), api.listIncome({ from: null, to: null }), api.listSavings(), api.listBudgets(),
      ])
      addSheet(wb, expenseSheet(entries, ctx.expenseCats, fmt), 'Expenses')
      addSheet(wb, incomeSheet(income, incName, fmt), 'Income')
      addSheet(wb, savingsSheet(savings, fmt), 'Savings')
      addSheet(wb, budgetSheet(budgets, d, expName), 'Budgets')
      file = `MyFinance_Full_Report_${stamp}.xlsx`
    } else file = `MyFinance_Analytics_${range.from}_to_${range.to}.xlsx`
  }
  downloadWorkbook(wb, file)
  return file
}
