import { parseMoneyInput, type ParsedMoney } from './money'
import type { Category, ExpenseEntry } from './types'

/**
 * Parse an expense cell. Empty = 0. Also accepts sums like "2+1.50"
 * for several purchases in the same category on the same day.
 */
export function parseExpenseCell(raw: string): ParsedMoney {
  const s = raw.trim()
  if (!s) return { ok: true, cents: 0 }
  const parts = s.split('+')
  let total = 0
  for (const p of parts) {
    if (!p.trim()) return { ok: false, error: 'Check the + signs' }
    const r = parseMoneyInput(p, { allowZero: true })
    if (!r.ok) return r
    total += r.cents
  }
  return { ok: true, cents: total }
}

/** Categories shown as columns: active ones plus inactive ones that hold amounts in `entries`. */
export function visibleColumns(categories: Category[], entries: Pick<ExpenseEntry, 'items'>[]): Category[] {
  const used = new Set<string>()
  for (const e of entries) for (const [id, c] of Object.entries(e.items)) if (c) used.add(id)
  return categories.filter((c) => c.is_active || used.has(c.id))
}

export interface AggregateRow { key: string; count: number; items: Record<string, number>; totalCents: number }

/** Sum entries into daily / monthly / yearly rows. */
export function aggregateEntries(entries: ExpenseEntry[], level: 'daily' | 'monthly' | 'yearly'): AggregateRow[] {
  const len = level === 'daily' ? 10 : level === 'monthly' ? 7 : 4
  const map = new Map<string, AggregateRow>()
  for (const e of entries) {
    const key = e.entry_date.slice(0, len)
    const row = map.get(key) ?? { key, count: 0, items: {}, totalCents: 0 }
    row.count++
    row.totalCents += e.totalCents
    for (const [id, c] of Object.entries(e.items)) row.items[id] = (row.items[id] ?? 0) + c
    map.set(key, row)
  }
  return [...map.values()]
}

export function columnTotals(rows: { items: Record<string, number> }[]): Record<string, number> {
  const t: Record<string, number> = {}
  for (const r of rows) for (const [id, c] of Object.entries(r.items)) t[id] = (t[id] ?? 0) + c
  return t
}
