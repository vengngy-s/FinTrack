import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { detectDateOrder, excelSerialToISO, parseCellAmount, parseCellDate } from './cells'
import { autoMap, mappingProblems } from './mapping'
import { buildRows, detectHeaderRow, markDuplicates, selectRowsToImport, summarizeRows } from './validate'
import { parseWorkbook } from './read'
import type { Category } from '../types'

const NAMES = ['Shopping', 'Breakfast', 'Food - Work', 'Food - Outdoor', 'Drink', 'Home Food', 'Petrol', 'Skin-care', 'Event Registration', 'Parking', 'Utilities', 'Medicine', 'Subscription', 'Other']
const cats: Category[] = NAMES.map((name, i) => ({ id: `c${i}`, name, is_active: true, sort_order: i + 1 }))
const HEADER = ['No.', 'Date', ...NAMES, 'Total', 'Remark']

describe('dates', () => {
  it('converts Excel serials', () => {
    expect(excelSerialToISO(46357)).toBe('2026-12-01')
    expect(excelSerialToISO(46357.75)).toBe('2026-12-01')
  })
  it('parses text dates day-first by default', () => {
    expect(parseCellDate('01/12/2026')).toEqual({ ok: true, iso: '2026-12-01' })
    expect(parseCellDate('01/12/2026', 'MDY')).toEqual({ ok: true, iso: '2026-01-12' })
    expect(parseCellDate('25/12/2026', 'MDY')).toEqual({ ok: true, iso: '2026-12-25' }) // unambiguous
    expect(parseCellDate('2026-12-03')).toEqual({ ok: true, iso: '2026-12-03' })
    expect(parseCellDate('3-Dec-2026')).toEqual({ ok: true, iso: '2026-12-03' })
    expect(parseCellDate('Dec 3, 2026')).toEqual({ ok: true, iso: '2026-12-03' })
    expect(parseCellDate('Thu, 03 Dec 2026')).toEqual({ ok: true, iso: '2026-12-03' })
    expect(parseCellDate('01/12/2026 00:00:00')).toEqual({ ok: true, iso: '2026-12-01' })
    expect(parseCellDate('1/12/26')).toEqual({ ok: true, iso: '2026-12-01' })
  })
  it('rejects bad dates', () => {
    expect(parseCellDate('31/02/2026').ok).toBe(false)
    expect(parseCellDate('hello').ok).toBe(false)
    expect(parseCellDate(null)).toEqual({ ok: false, error: 'Missing date' })
  })
  it('detects day-first vs month-first', () => {
    expect(detectDateOrder(['01/12/2026', '13/12/2026'])).toMatchObject({ order: 'DMY', ambiguous: false })
    expect(detectDateOrder(['12/01/2026', '12/13/2026'])).toMatchObject({ order: 'MDY', ambiguous: false })
    expect(detectDateOrder(['01/12/2026', '02/12/2026'])).toMatchObject({ ambiguous: true })
    expect(detectDateOrder([46357])).toMatchObject({ ambiguous: false, textDates: 0 })
  })
})

describe('amounts', () => {
  it('parses USD values to cents', () => {
    expect(parseCellAmount(15)).toMatchObject({ ok: true, cents: 1500 })
    expect(parseCellAmount(0.1 + 0.2)).toMatchObject({ ok: true, cents: 30 })
    expect(parseCellAmount('$1,250.50')).toMatchObject({ ok: true, cents: 125050 })
    expect(parseCellAmount('2.5 USD')).toMatchObject({ ok: true, cents: 250 })
    expect(parseCellAmount(null)).toMatchObject({ ok: true, cents: 0, empty: true })
    expect(parseCellAmount('-')).toMatchObject({ ok: true, cents: 0, empty: true })
  })
  it('rejects negatives, text and non-USD', () => {
    expect(parseCellAmount(-3).ok).toBe(false)
    expect(parseCellAmount('(3.00)').ok).toBe(false)
    expect(parseCellAmount('abc').ok).toBe(false)
    expect(parseCellAmount('4000៛')).toMatchObject({ ok: false, nonUsd: true })
    expect(parseCellAmount('10000 KHR')).toMatchObject({ ok: false, nonUsd: true })
  })
})

describe('mapping', () => {
  it('maps the standard layout automatically', () => {
    const m = autoMap(HEADER, cats)
    expect(m[0]).toEqual({ type: 'no' })
    expect(m[1]).toEqual({ type: 'date' })
    expect(m[2]).toEqual({ type: 'category', categoryId: 'c0' })
    expect(m[9]).toEqual({ type: 'category', categoryId: 'c7' }) // Skin-care
    expect(m[16]).toEqual({ type: 'total' })
    expect(m[17]).toEqual({ type: 'remark' })
    expect(mappingProblems(m)).toEqual([])
  })
  it('handles different spellings', () => {
    const m = autoMap(['Date', 'skincare', 'Food-work', 'Fuel', 'Remarks', 'Mystery'], cats)
    expect(m.map((t) => (t.type === 'category' ? t.categoryId : t.type))).toEqual(['date', 'c7', 'c2', 'c6', 'remark', 'ignore'])
  })
  it('reports missing date and duplicates', () => {
    expect(mappingProblems([{ type: 'category', categoryId: 'c0' }])).toContain('Choose which column holds the Date.')
    expect(mappingProblems([{ type: 'date' }, { type: 'category', categoryId: 'c0' }, { type: 'category', categoryId: 'c0' }]).length).toBe(1)
  })
})

function sheet(rows: unknown[][]) { return [HEADER, ...rows] as never }
const blankCats = () => Array(14).fill(null)
function row(no: number | string | null, date: unknown, amounts: Record<number, unknown>, total: unknown, remark: unknown = null) {
  const a = blankCats()
  for (const [i, v] of Object.entries(amounts)) a[Number(i)] = v
  return [no, date, ...a, total, remark]
}

describe('validation', () => {
  const s = sheet([
    row(1, '01/12/2026', { 0: 15, 1: 2, 2: 3, 6: 5 }, 25),          // valid (Shopping, Breakfast, Food-Work, Petrol)
    row(2, '02/12/2026', { 1: 2, 2: 4 }, 6),                         // valid
    row(3, '03/12/2026', { 0: 10, 2: 3, 6: 5 }, 20, 'typo total'),   // total mismatch (18 vs 20)
    row(4, null, { 1: 2 }, 2),                                       // missing date
    row(5, '05/12/2026', { 1: 'two' }, 2),                           // non-numeric
    row(6, '06/12/2026', { 1: -2 }, -2),                             // negative
    row(7, '07/12/2026', {}, 0),                                     // no amounts → empty
    row(8, '02/12/2026', { 1: 2, 2: 4 }, 6),                         // duplicate of row 2 within file
    [],                                                              // blank row ignored
    row('Total', null, { 0: 25, 1: 8 }, 59),                         // summary row
  ])
  const m = autoMap(HEADER, cats)
  const rows = markDuplicates(buildRows(s, 0, m, 'DMY'), [], cats)

  it('classifies every row', () => {
    expect(rows.map((r) => r.status)).toEqual(['valid', 'valid', 'valid', 'invalid', 'invalid', 'invalid', 'empty', 'valid', 'summary'])
    expect(rows[0]).toMatchObject({ date: '2026-12-01', sumCents: 2500, totalMismatch: false, rowNumber: 2 })
    expect(rows[0].items).toEqual({ 'cat:c0': 1500, 'cat:c1': 200, 'cat:c2': 300, 'cat:c6': 500 })
    expect(rows[2].totalMismatch).toBe(true)
    expect(rows[3].errors[0]).toBe('Missing date')
    expect(rows[4].errors[0]).toMatch(/Breakfast/)
    expect(rows[5].errors[0]).toMatch(/negative/)
    expect(rows[7].duplicate).toBe('file')
  })

  it('summarizes and selects rows by the user’s choices', () => {
    const strict = { duplicates: 'skip', mismatches: 'exclude' } as const
    expect(summarizeRows(rows, strict)).toMatchObject({ totalRows: 9, invalidRows: 3, duplicateRows: 1, mismatchRows: 1, emptyRows: 1, summaryRows: 1, readyRows: 2, readyCents: 3100, excludedMismatch: 1 })
    const loose = { duplicates: 'import', mismatches: 'recalculate' } as const
    expect(selectRowsToImport(rows, loose).length).toBe(4)
    expect(summarizeRows(rows, loose).readyCents).toBe(2500 + 600 + 1800 + 600)
  })

  it('flags rows already in the database (re-importing the same file)', () => {
    const existing: { entry_date: string; items: Record<string, number>; remark: string | null }[] = [
      { entry_date: '2026-12-01', items: { c0: 1500, c1: 200, c2: 300, c6: 500 }, remark: null },
      { entry_date: '2026-12-02', items: { c1: 200, c2: 400 }, remark: '' },
    ]
    const again = markDuplicates(buildRows(s, 0, m, 'DMY'), existing, cats)
    expect(again[0].duplicate).toBe('existing')
    expect(again[1].duplicate).toBe('existing')
    expect(again[7].duplicate).toBe('file')
    expect(again[2].duplicate).toBe(null)
  })

  it('finds the header row below a title', () => {
    expect(detectHeaderRow([['My expenses Dec 2026'], [], HEADER as never], cats)).toBe(2)
  })
})

describe('reading real files', () => {
  it('reads an .xlsx with true date cells and a title row', () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ['December expenses'],
      HEADER,
      [1, new Date(Date.UTC(2026, 11, 1)), 15, 2, 3, null, null, null, 5, null, null, null, null, null, null, null, 25, 'groceries'],
      [2, new Date(Date.UTC(2026, 11, 2)), null, 2, 4, null, null, null, null, null, null, null, null, null, null, null, 6, null],
    ], { cellDates: true })
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Dec')
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['other']]), 'Notes')
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
    const sheets = parseWorkbook(buf, 'dec.xlsx')
    expect(sheets.map((x) => x.name)).toEqual(['Dec', 'Notes'])
    const grid = sheets[0].rows
    const h = detectHeaderRow(grid, cats)
    expect(h).toBe(1)
    const rows = buildRows(grid, h, autoMap(grid[h], cats), 'DMY')
    expect(rows.map((r) => [r.rowNumber, r.date, r.sumCents, r.status])).toEqual([[3, '2026-12-01', 2500, 'valid'], [4, '2026-12-02', 600, 'valid']])
  })

  it('reads a CSV without guessing day/month', () => {
    const csv = 'No.,Date,Shopping,Breakfast,Total,Remark\n1,01/12/2026,15.00,2.00,17.00,a\n2,13/12/2026,,"1,000.00",1000,b\n'
    const buf = new TextEncoder().encode('\uFEFF' + csv).buffer as ArrayBuffer
    const [{ rows: grid }] = parseWorkbook(buf, 'x.csv')
    const rows = buildRows(grid, 0, autoMap(grid[0], cats), detectDateOrder(grid.slice(1).map((r) => r[1])).order)
    expect(rows[0]).toMatchObject({ date: '2026-12-01', sumCents: 1700, status: 'valid' })
    expect(rows[1]).toMatchObject({ date: '2026-12-13', sumCents: 100000, status: 'valid' })
    expect(rows[1].warnings.join()).toMatch(/unusually large/)
  })

  it('reads a legacy .xls file', () => {
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Date', 'Drink'], ['04/12/2026', 1.5]]), 'S1')
    const buf = XLSX.write(wb, { type: 'array', bookType: 'biff8' }) as ArrayBuffer
    const [{ rows: grid }] = parseWorkbook(buf, 'old.xls')
    const rows = buildRows(grid, 0, autoMap(grid[0], cats), 'DMY')
    expect(rows[0]).toMatchObject({ date: '2026-12-04', sumCents: 150, items: { 'cat:c4': 150 } })
  })
})
