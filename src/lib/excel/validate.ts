import type { Category, ExpenseEntry } from '../types'
import { parseCellAmount, parseCellDate, type CellValue, type DateOrder } from './cells'
import { targetKey, type Mapping } from './mapping'

export type RowStatus = 'valid' | 'invalid' | 'empty' | 'summary'

export interface ImportRow {
  /** Row number as shown in Excel (1-based). */
  rowNumber: number
  status: RowStatus
  errors: string[]
  warnings: string[]
  date: string | null
  remark: string | null
  /** target key ("cat:<id>" or "new:<name>") → cents */
  items: Record<string, number>
  sumCents: number
  fileTotalCents: number | null
  totalMismatch: boolean
  duplicate: null | 'existing' | 'file'
  fingerprint: string
}

const SUMMARY_LABEL = /^\s*(grand\s*total|sub\s*-?\s*total|total|sum|totals)\b/i

const isBlank = (v: CellValue) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '')

export function cellText(v: CellValue): string {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  return String(v).trim()
}

/** Build validated rows from the sheet (rows after the header row). */
export function buildRows(sheet: CellValue[][], headerRow: number, mapping: Mapping, order: DateOrder): ImportRow[] {
  const out: ImportRow[] = []
  const dateCol = mapping.findIndex((t) => t.type === 'date')
  const totalCol = mapping.findIndex((t) => t.type === 'total')
  const remarkCol = mapping.findIndex((t) => t.type === 'remark')
  const noCol = mapping.findIndex((t) => t.type === 'no')
  const amountCols = mapping.map((t, i) => ({ t, i })).filter(({ t }) => t.type === 'category' || t.type === 'new')

  for (let r = headerRow + 1; r < sheet.length; r++) {
    const cells = sheet[r] ?? []
    if (cells.every(isBlank)) continue
    const row: ImportRow = {
      rowNumber: r + 1, status: 'valid', errors: [], warnings: [], date: null,
      remark: remarkCol >= 0 ? cellText(cells[remarkCol]) || null : null,
      items: {}, sumCents: 0, fileTotalCents: null, totalMismatch: false, duplicate: null, fingerprint: '',
    }
    const dateCell = dateCol >= 0 ? cells[dateCol] : null
    const labelCells = [dateCell, noCol >= 0 ? cells[noCol] : null, remarkCol >= 0 ? cells[remarkCol] : null]
    if (labelCells.some((v) => typeof v === 'string' && SUMMARY_LABEL.test(v)) && (isBlank(dateCell) || typeof dateCell === 'string' && SUMMARY_LABEL.test(dateCell))) {
      row.status = 'summary'
      out.push(row)
      continue
    }

    let anyAmount = false
    for (const { t, i } of amountCols) {
      const res = parseCellAmount(cells[i])
      const key = targetKey(t)
      if (!res.ok) { row.errors.push(`${columnName(t, sheet[headerRow]?.[i])}: ${res.error}`); continue }
      if (res.warning) row.warnings.push(`${columnName(t, sheet[headerRow]?.[i])}: ${res.warning}`)
      if (res.cents > 0) {
        anyAmount = true
        row.items[key] = (row.items[key] ?? 0) + res.cents
        row.sumCents += res.cents
        if (res.cents >= 100000) row.warnings.push(`${columnName(t, sheet[headerRow]?.[i])}: ${(res.cents / 100).toFixed(2)} is unusually large. Check that it is in USD.`)
      }
    }

    if (totalCol >= 0 && !isBlank(cells[totalCol])) {
      const tot = parseCellAmount(cells[totalCol])
      if (tot.ok) {
        row.fileTotalCents = tot.cents
        if (tot.cents !== row.sumCents) {
          row.totalMismatch = true
          row.warnings.push(`Total in file is ${(tot.cents / 100).toFixed(2)} but the categories add up to ${(row.sumCents / 100).toFixed(2)}`)
        }
      } else {
        row.warnings.push(`Total column: ${tot.error} (ignored; the total is always recalculated from categories)`)
      }
    }

    if (isBlank(dateCell)) {
      if (!anyAmount && row.errors.length === 0) { row.status = 'empty'; out.push(row); continue }
      row.errors.unshift('Missing date')
    } else {
      const d = parseCellDate(dateCell, order)
      if (d.ok) row.date = d.iso
      else row.errors.unshift(d.error)
    }

    if (row.errors.length) row.status = 'invalid'
    else if (!anyAmount) row.status = 'empty'
    out.push(row)
  }
  return out
}

function columnName(t: Mapping[number], header: CellValue): string {
  if (t.type === 'new') return t.name
  return cellText(header) || 'Amount'
}

const normRemark = (s: string | null | undefined) => (s ?? '').trim().replace(/\s+/g, ' ').toLowerCase()

/** Same date + same category amounts + same remark = duplicate. Category is compared by name. */
export function fingerprint(date: string, itemsByName: Record<string, number>, remark: string | null | undefined): string {
  const parts = Object.entries(itemsByName)
    .filter(([, c]) => c > 0)
    .map(([n, c]) => `${n.trim().toLowerCase()}=${c}`)
    .sort()
  return `${date}|${parts.join(',')}|${normRemark(remark)}`
}

/** Convert "cat:<id>" / "new:<name>" keys to category names. */
export function keyToName(key: string, categories: Category[]): string {
  if (key.startsWith('cat:')) return categories.find((c) => c.id === key.slice(4))?.name ?? key
  return key.slice(4)
}

/**
 * Flag duplicates against records already saved (`existing`) and earlier rows in the same file.
 * Existing matches are consumed one-for-one, so importing the same file twice flags every row.
 */
export function markDuplicates(rows: ImportRow[], existing: Pick<ExpenseEntry, 'entry_date' | 'items' | 'remark'>[], categories: Category[]): ImportRow[] {
  const nameOf = (id: string) => categories.find((c) => c.id === id)?.name ?? id
  const pool = new Map<string, number>()
  for (const e of existing) {
    const byName: Record<string, number> = {}
    for (const [id, c] of Object.entries(e.items)) byName[nameOf(id)] = (byName[nameOf(id)] ?? 0) + c
    const fp = fingerprint(e.entry_date, byName, e.remark)
    pool.set(fp, (pool.get(fp) ?? 0) + 1)
  }
  const seen = new Set<string>()
  return rows.map((r) => {
    if (r.status !== 'valid' || !r.date) return r
    const byName: Record<string, number> = {}
    for (const [k, c] of Object.entries(r.items)) byName[keyToName(k, categories)] = (byName[keyToName(k, categories)] ?? 0) + c
    const fp = fingerprint(r.date, byName, r.remark)
    let duplicate: ImportRow['duplicate'] = null
    if ((pool.get(fp) ?? 0) > 0) { duplicate = 'existing'; pool.set(fp, pool.get(fp)! - 1) }
    else if (seen.has(fp)) duplicate = 'file'
    seen.add(fp)
    return { ...r, fingerprint: fp, duplicate }
  })
}

export interface ImportOptions { duplicates: 'skip' | 'import'; mismatches: 'exclude' | 'recalculate' }

export interface ImportSummary {
  totalRows: number
  validRows: number
  invalidRows: number
  duplicateRows: number
  mismatchRows: number
  emptyRows: number
  summaryRows: number
  readyRows: number
  readyCents: number
  excludedMismatch: number
  duplicatesImported: number
}

export function selectRowsToImport(rows: ImportRow[], opts: ImportOptions): ImportRow[] {
  return rows.filter((r) =>
    r.status === 'valid'
    && (!r.duplicate || opts.duplicates === 'import')
    && (!r.totalMismatch || opts.mismatches === 'recalculate'))
}

export function summarizeRows(rows: ImportRow[], opts: ImportOptions): ImportSummary {
  const ready = selectRowsToImport(rows, opts)
  const valid = rows.filter((r) => r.status === 'valid')
  return {
    totalRows: rows.length,
    validRows: valid.filter((r) => !r.duplicate).length,
    invalidRows: rows.filter((r) => r.status === 'invalid').length,
    duplicateRows: valid.filter((r) => r.duplicate).length,
    mismatchRows: valid.filter((r) => r.totalMismatch).length,
    emptyRows: rows.filter((r) => r.status === 'empty').length,
    summaryRows: rows.filter((r) => r.status === 'summary').length,
    readyRows: ready.length,
    readyCents: ready.reduce((t, r) => t + r.sumCents, 0),
    excludedMismatch: opts.mismatches === 'exclude' ? valid.filter((r) => r.totalMismatch && (!r.duplicate || opts.duplicates === 'import')).length : 0,
    duplicatesImported: opts.duplicates === 'import' ? valid.filter((r) => r.duplicate && (!r.totalMismatch || opts.mismatches === 'recalculate')).length : 0,
  }
}

/** Index of the most likely header row in the first 30 rows. */
export function detectHeaderRow(sheet: CellValue[][], categories: Category[]): number {
  const names = new Set(categories.map((c) => c.name.toLowerCase().replace(/[^a-z0-9]/g, '')))
  const special = new Set(['date', 'total', 'remark', 'remarks', 'no', 'note', 'notes'])
  let best = 0, bestScore = 0
  for (let r = 0; r < Math.min(30, sheet.length); r++) {
    const score = (sheet[r] ?? []).reduce<number>((s, v) => {
      if (typeof v !== 'string') return s
      const n = v.toLowerCase().replace(/[^a-z0-9]/g, '')
      return s + (names.has(n) || special.has(n) ? 1 : 0)
    }, 0)
    if (score > bestScore) { best = r; bestScore = score }
  }
  return best
}
