import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { addSheet, analyticsSheet, expenseSheet, newWorkbook, summarySheet, workbookToArray } from './export'
import { parseWorkbook } from './read'
import { autoMap } from './mapping'
import { buildRows, detectHeaderRow } from './validate'
import type { Category, ExpenseEntry } from '../types'
import type { FinanceData } from '../analytics'

const cats: Category[] = ['Shopping', 'Breakfast', 'Petrol', 'Medicine'].map((name, i) => ({ id: `c${i}`, name, is_active: name !== 'Medicine', sort_order: i }))
const entry = (id: string, date: string, items: Record<string, number>, remark: string | null = null): ExpenseEntry =>
  ({ id, entry_date: date, remark, import_batch_id: null, created_at: date + id, items, totalCents: Object.values(items).reduce((a, b) => a + b, 0) })
const entries = [entry('a', '2026-12-01', { c0: 1500, c1: 200, c2: 500 }, 'groceries'), entry('b', '2026-12-02', { c1: 250 }), entry('c', '2026-12-02', { c2: 1999 })]

describe('Excel export', () => {
  it('writes the wide layout with real dates, USD numbers and a Total row', () => {
    const wb = newWorkbook()
    addSheet(wb, expenseSheet(entries, cats, 'DD/MM/YYYY'), 'Expenses')
    const buf = workbookToArray(wb)
    // Values: read plainly (dates as serial numbers, like the importer does).
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(XLSX.read(buf, { type: 'array' }).Sheets.Expenses, { header: 1, raw: true })
    // Formats: read with number formats kept.
    const ws = XLSX.read(buf, { type: 'array', cellNF: true }).Sheets.Expenses
    expect(aoa[0]).toEqual(['No.', 'Date', 'Shopping', 'Breakfast', 'Petrol', 'Total', 'Remark']) // inactive, unused Medicine left out
    expect(aoa[1]).toEqual([1, 46357, 15, 2, 5, 22, 'groceries'])
    expect(aoa[4]).toEqual(['Total', undefined, 15, 4.5, 24.99, 44.49])
    expect(ws.C2.z).toBe('"$"#,##0.00')
    expect(ws.B2.z).toBe('dd/mm/yyyy')
  })

  it('re-imports into the same records (round trip)', () => {
    const wb = newWorkbook()
    addSheet(wb, expenseSheet(entries, cats, 'DD/MM/YYYY'), 'Expenses')
    const [{ rows: grid }] = parseWorkbook(workbookToArray(wb), 'export.xlsx')
    const h = detectHeaderRow(grid, cats)
    const rows = buildRows(grid, h, autoMap(grid[h], cats), 'DMY')
    expect(rows.filter((r) => r.status === 'valid').map((r) => [r.date, r.sumCents, r.totalMismatch])).toEqual([
      ['2026-12-01', 2200, false], ['2026-12-02', 250, false], ['2026-12-02', 1999, false],
    ])
    expect(rows.filter((r) => r.status === 'summary')).toHaveLength(1)
  })

  it('builds Summary and Analytics sheets', () => {
    const d: FinanceData = {
      openingCents: 0,
      income: [{ date: '2026-12-01', categoryId: 'sal', cents: 60000 }],
      expenses: entries.flatMap((e) => Object.entries(e.items).map(([categoryId, cents]) => ({ date: e.entry_date, categoryId, entryId: e.id, cents }))),
      savings: [{ date: '2026-12-01', type: 'contribution', cents: 10000 }],
    }
    const name = (id: string) => cats.find((c) => c.id === id)?.name ?? id
    const wb = newWorkbook()
    addSheet(wb, summarySheet(d, { from: '2026-12-01', to: '2026-12-31' }, name, 'December 2026'), 'Summary')
    addSheet(wb, analyticsSheet(d, { from: '2026-12-01', to: '2026-12-31' }, name, 'December 2026'), 'Analytics')
    const back = XLSX.read(workbookToArray(wb), { type: 'array' })
    const s = XLSX.utils.sheet_to_json<unknown[]>(back.Sheets.Summary, { header: 1, raw: true })
    const get = (label: string) => s.find((r) => r[0] === label)?.[1]
    expect(get('Total income')).toBe(600)
    expect(get('Total expenses')).toBe(44.49)
    expect(get('Available balance (end of period)')).toBe(600 - 44.49 - 100)
    expect(s.find((r) => r[0] === 'Petrol')).toEqual(['Petrol', 24.99, 2, 12.495, 12.495, 5, 19.99, 56.2])
    const a = XLSX.utils.sheet_to_json<unknown[]>(back.Sheets.Analytics, { header: 1, raw: true })
    expect(a.find((r) => r[0] === 'Daily spending')?.slice(2, 5)).toEqual([2, 44.49, 22.245])
  })
})
