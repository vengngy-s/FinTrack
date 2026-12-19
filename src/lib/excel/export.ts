// Builds Excel workbooks. All money cells are real numbers formatted as USD,
// and dates are real Excel dates, so the files can be sorted, summed and
// re-imported into MyFinance without changes.
import * as XLSX from 'xlsx'
import type { Category, ExpenseEntry, IncomeTx, SavingsRow } from '../types'
import type { BudgetItem, FinanceData, MonthRow, StatRow } from '../analytics'
import { balancesAsOf, categoryStats, descriptiveTable, monthlySeries, savingsRate, totals } from '../analytics'
import { visibleColumns } from '../expenses'
import { formatDate, monthLabel, parseISO, type DateFormat } from '../dates'
import type { Range } from '../periods'
import { utilization, formatUtilization } from '../budget'

const USD = '"$"#,##0.00'
const PCT = '0.0"%"'
type Cell = string | number | null | { v: number; z: string } | { v: string; t: 's' }

const money = (cents: number | null | undefined): Cell => (cents === null || cents === undefined ? null : { v: Math.round(cents) / 100, z: USD })
const moneyRaw = (cents: number | null | undefined): Cell => (cents === null || cents === undefined ? null : { v: cents / 100, z: USD })
const pct = (v: number | null): Cell => (v === null || !Number.isFinite(v) ? 'N/A' : { v: Math.round(v * 10) / 10, z: PCT })

function excelDate(iso: string, fmt: DateFormat): Cell {
  const { y, m, d } = parseISO(iso)
  const serial = (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000
  return { v: serial, z: fmt === 'MM/DD/YYYY' ? 'mm/dd/yyyy' : fmt === 'YYYY-MM-DD' ? 'yyyy-mm-dd' : 'dd/mm/yyyy' }
}

function sheet(rows: Cell[][], widths: number[]): XLSX.WorkSheet {
  const plain = rows.map((r) => r.map((c) => (c && typeof c === 'object' ? c.v : c)))
  const ws = XLSX.utils.aoa_to_sheet(plain)
  rows.forEach((r, ri) => r.forEach((c, ci) => {
    if (c && typeof c === 'object' && 'z' in c) {
      const ref = XLSX.utils.encode_cell({ r: ri, c: ci })
      if (ws[ref]) { ws[ref].z = c.z; ws[ref].t = 'n' }
    }
  }))
  ws['!cols'] = widths.map((w) => ({ wch: w }))
  return ws
}

/** Expenses in the preferred wide layout: No. | Date | one column per category | Total | Remark, plus a Total row. */
export function expenseSheet(entries: ExpenseEntry[], categories: Category[], fmt: DateFormat): XLSX.WorkSheet {
  const cols = visibleColumns(categories, entries).filter((c) => c.is_active || entries.some((e) => e.items[c.id]))
  const sorted = entries.slice().sort((a, b) => a.entry_date.localeCompare(b.entry_date) || a.created_at.localeCompare(b.created_at))
  const rows: Cell[][] = [['No.', 'Date', ...cols.map((c) => c.name), 'Total', 'Remark']]
  sorted.forEach((e, i) => rows.push([i + 1, excelDate(e.entry_date, fmt), ...cols.map((c) => money(e.items[c.id] ?? 0)), money(e.totalCents), e.remark ?? '']))
  const colTotal = (id: string) => sorted.reduce((t, e) => t + (e.items[id] ?? 0), 0)
  rows.push(['Total', null, ...cols.map((c) => money(colTotal(c.id))), money(sorted.reduce((t, e) => t + e.totalCents, 0)), null])
  return sheet(rows, [6, 12, ...cols.map((c) => Math.max(10, c.name.length + 2)), 12, 30])
}

export function incomeSheet(rows: IncomeTx[], nameOf: (id: string) => string, fmt: DateFormat): XLSX.WorkSheet {
  const s = rows.slice().sort((a, b) => a.transaction_date.localeCompare(b.transaction_date))
  const out: Cell[][] = [['No.', 'Date', 'Category', 'Amount ($)', 'Remark']]
  s.forEach((r, i) => out.push([i + 1, excelDate(r.transaction_date, fmt), nameOf(r.category_id), money(r.amountCents), r.remark ?? '']))
  out.push(['Total', null, null, money(s.reduce((t, r) => t + r.amountCents, 0)), null])
  return sheet(out, [6, 12, 16, 12, 30])
}

export function savingsSheet(rows: SavingsRow[], fmt: DateFormat): XLSX.WorkSheet {
  const s = rows.slice().sort((a, b) => a.transaction_date.localeCompare(b.transaction_date))
  const out: Cell[][] = [['No.', 'Date', 'Type', 'Amount ($)', 'Balance after ($)', 'Remark']]
  let bal = 0
  s.forEach((r, i) => {
    bal += r.transaction_type === 'contribution' ? r.amountCents : -r.amountCents
    out.push([i + 1, excelDate(r.transaction_date, fmt), r.transaction_type === 'contribution' ? 'Contribution' : 'Withdrawal', money(r.amountCents), money(bal), r.remark ?? ''])
  })
  return sheet(out, [6, 12, 14, 12, 16, 30])
}

export function budgetSheet(budgets: BudgetItem[], d: FinanceData, nameOf: (id: string) => string): XLSX.WorkSheet {
  const out: Cell[][] = [['Year', 'Month', 'Category', 'Budget ($)', 'Actual ($)', 'Remaining ($)', 'Utilization']]
  const sorted = budgets.slice().sort((a, b) => a.year - b.year || a.month - b.month || (a.categoryId === null ? -1 : b.categoryId === null ? 1 : nameOf(a.categoryId).localeCompare(nameOf(b.categoryId))))
  for (const b of sorted) {
    const key = `${b.year}-${String(b.month).padStart(2, '0')}`
    const spent = d.expenses.filter((x) => x.date.startsWith(key) && (b.categoryId === null || x.categoryId === b.categoryId)).reduce((t, x) => t + x.cents, 0)
    const u = utilization(spent, b.cents)
    out.push([b.year, monthLabel(key).split(' ')[0], b.categoryId ? nameOf(b.categoryId) : 'Overall limit', money(b.cents), money(spent), money(b.cents - spent), u !== null && Number.isFinite(u) ? pct(u) : formatUtilization(u)])
  }
  return sheet(out, [6, 8, 20, 12, 12, 14, 12])
}

/** Summary: totals, category breakdown and monthly statistics for a period. */
export function summarySheet(d: FinanceData, r: Range, nameOf: (id: string) => string, title: string): XLSX.WorkSheet {
  const t = totals(d, r)
  const bal = balancesAsOf(d, r.to)
  const cats = categoryStats(d.expenses.filter((x) => x.date >= r.from && x.date <= r.to))
  const months = monthlySeries(d, monthsIn(r))
  const rows: Cell[][] = [
    ['MyFinance – financial report (USD)'],
    ['Period', title],
    ['Generated', new Date().toLocaleString()],
    [],
    ['Totals'],
    ['Total income', money(t.income)],
    ['Total expenses', money(t.expenses)],
    ['Total savings contributions', money(t.contributions)],
    ['Total savings withdrawals', money(t.withdrawals)],
    ['Current savings balance (end of period)', money(bal.savings)],
    ['Available balance (end of period)', money(bal.available)],
    ['Opening balance', money(d.openingCents)],
    ['Savings rate', pct(savingsRate(t))],
    [],
    ['Expense category breakdown'],
    ['Category', 'Total ($)', 'Transactions', 'Average ($)', 'Median ($)', 'Minimum ($)', 'Maximum ($)', '% of expenses'],
    ...cats.map((c) => [nameOf(c.categoryId), money(c.total), c.count, moneyRaw(c.stats.mean), moneyRaw(c.stats.median), money(c.stats.min), money(c.stats.max), pct(c.share)] as Cell[]),
    [],
    ['Monthly statistics'],
    ['Month', 'Income ($)', 'Expenses ($)', 'Savings contributions ($)', 'Savings withdrawals ($)', 'Income − expenses ($)', 'Savings rate', 'Savings balance ($)'],
    ...months.map((m: MonthRow) => [m.label, money(m.income), money(m.expenses), money(m.contributions), money(m.withdrawals), money(m.income - m.expenses), pct(m.income ? (m.contributions / m.income) * 100 : null), money(m.savingsBalance)] as Cell[]),
  ]
  return sheet(rows, [40, 14, 14, 22, 22, 20, 14, 18])
}

/** Descriptive statistics with the observation unit of every row. */
export function analyticsSheet(d: FinanceData, r: Range, nameOf: (id: string) => string, title: string): XLSX.WorkSheet {
  const head: Cell[] = ['Measure', 'Observation unit', 'Count', 'Sum ($)', 'Mean ($)', 'Median ($)', 'Minimum ($)', 'Maximum ($)', 'Range ($)', 'Variance ($²)', 'Std. deviation ($)', 'Q1 ($)', 'Q2 ($)', 'Q3 ($)', 'IQR ($)']
  const line = (label: string, unit: string, s: StatRow['stats']): Cell[] => [
    label, unit, s.count, money(s.sum), moneyRaw(s.mean), moneyRaw(s.median), money(s.min), money(s.max), money(s.range),
    s.variance === null ? 'N/A' : { v: Math.round((s.variance / 10000) * 10000) / 10000, z: '#,##0.0000' }, s.sd === null ? 'N/A' : moneyRaw(s.sd),
    moneyRaw(s.q1), moneyRaw(s.q2), moneyRaw(s.q3), moneyRaw(s.iqr),
  ]
  const rows: Cell[][] = [
    ['Descriptive statistics (USD)', title],
    ['Quartiles: linear interpolation, same as Excel QUARTILE.INC. Variance and standard deviation: sample (n − 1). Days or months without records are not counted as $0.'],
    [],
    head,
    ...descriptiveTable(d, r).map((row) => line(row.label, row.unit, row.stats)),
    [],
    ['By expense category'],
    head,
    ...categoryStats(d.expenses.filter((x) => x.date >= r.from && x.date <= r.to)).map((c) => line(nameOf(c.categoryId), 'One category amount in a record', c.stats)),
  ]
  return sheet(rows, [26, 40, 8, 12, 12, 12, 12, 12, 12, 14, 16, 10, 10, 10, 10])
}

function monthsIn(r: Range): string[] {
  const a = parseISO(r.from), b = parseISO(r.to)
  const out: string[] = []
  let y = a.y, m = a.m
  while ((y < b.y || (y === b.y && m <= b.m)) && out.length < 1200) {
    out.push(`${y}-${String(m).padStart(2, '0')}`)
    m++; if (m > 12) { m = 1; y++ }
  }
  return out
}

export function newWorkbook(): XLSX.WorkBook { return XLSX.utils.book_new() }
export function addSheet(wb: XLSX.WorkBook, ws: XLSX.WorkSheet, name: string) { XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31)) }
export function workbookToArray(wb: XLSX.WorkBook): ArrayBuffer { return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer }
export function downloadWorkbook(wb: XLSX.WorkBook, filename: string) { XLSX.writeFile(wb, filename, { compression: true }) }

export const rangeTitle = (r: Range, fmt: DateFormat) => `${formatDate(r.from, fmt)} – ${formatDate(r.to, fmt)}`
