import { addMonths, daysInMonth, monthEnd, monthStart, parseISO, todayISO, toISODate } from './dates'

export type PresetId = 'this_month' | 'last_month' | 'last_3_months' | 'last_6_months' | 'this_year' | 'previous_year' | 'all_time' | 'custom'

export const PRESETS: { id: PresetId; label: string }[] = [
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'last_3_months', label: 'Last 3 Months' },
  { id: 'last_6_months', label: 'Last 6 Months' },
  { id: 'this_year', label: 'This Year' },
  { id: 'previous_year', label: 'Previous Year' },
  { id: 'all_time', label: 'All Time' },
  { id: 'custom', label: 'Custom Range' },
]

export interface Range { from: string; to: string }

/** Inclusive date range for a preset. "Last 3 months" = this month and the two before it. */
export function presetRange(id: PresetId, today = todayISO(), custom?: Range, earliest?: string): Range {
  const { y, m } = parseISO(today)
  const back = (n: number) => { const s = addMonths(y, m, -n); return monthStart(s.y, s.m) }
  switch (id) {
    case 'this_month': return { from: monthStart(y, m), to: monthEnd(y, m) }
    case 'last_month': { const p = addMonths(y, m, -1); return { from: monthStart(p.y, p.m), to: monthEnd(p.y, p.m) } }
    case 'last_3_months': return { from: back(2), to: monthEnd(y, m) }
    case 'last_6_months': return { from: back(5), to: monthEnd(y, m) }
    case 'this_year': return { from: toISODate(y, 1, 1), to: toISODate(y, 12, 31) }
    case 'previous_year': return { from: toISODate(y - 1, 1, 1), to: toISODate(y - 1, 12, 31) }
    case 'all_time': return { from: earliest && earliest < today ? earliest : monthStart(y, m), to: today > monthEnd(y, m) ? today : monthEnd(y, m) }
    case 'custom': return custom ?? { from: monthStart(y, m), to: monthEnd(y, m) }
  }
}

/** Number of calendar days in an inclusive range. */
export function dayCount(r: Range): number {
  const a = parseISO(r.from), b = parseISO(r.to)
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000) + 1
}

function shiftDays(iso: string, delta: number): string {
  const { y, m, d } = parseISO(iso)
  const t = new Date(Date.UTC(y, m - 1, d) + delta * 86400000)
  return toISODate(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}

export type CompareMode = 'month' | 'quarter' | 'year' | 'custom'

/** Current and previous period for a comparison mode. */
export function comparePeriods(mode: CompareMode, today = todayISO(), customA?: Range, customB?: Range): { current: Range; previous: Range; currentLabel: string; previousLabel: string } {
  const { y, m } = parseISO(today)
  if (mode === 'month') {
    const p = addMonths(y, m, -1)
    return { current: { from: monthStart(y, m), to: monthEnd(y, m) }, previous: { from: monthStart(p.y, p.m), to: monthEnd(p.y, p.m) }, currentLabel: 'This month', previousLabel: 'Last month' }
  }
  if (mode === 'quarter') {
    const q = Math.floor((m - 1) / 3)
    const start = addMonths(y, q * 3 + 1, 0)
    const prev = addMonths(start.y, start.m, -3)
    const endOf = (s: { y: number; m: number }) => { const e = addMonths(s.y, s.m, 2); return monthEnd(e.y, e.m) }
    return {
      current: { from: monthStart(start.y, start.m), to: endOf(start) }, previous: { from: monthStart(prev.y, prev.m), to: endOf(prev) },
      currentLabel: `Q${q + 1} ${y}`, previousLabel: `Q${((q + 3) % 4) + 1} ${q === 0 ? y - 1 : y}`,
    }
  }
  if (mode === 'year') {
    return { current: { from: toISODate(y, 1, 1), to: toISODate(y, 12, 31) }, previous: { from: toISODate(y - 1, 1, 1), to: toISODate(y - 1, 12, 31) }, currentLabel: String(y), previousLabel: String(y - 1) }
  }
  const a = customA ?? { from: monthStart(y, m), to: monthEnd(y, m) }
  const b = customB ?? previousRange(a)
  return { current: a, previous: b, currentLabel: 'Period A', previousLabel: 'Period B' }
}

/** The range of the same length immediately before `r`. Whole-month ranges step back whole months. */
export function previousRange(r: Range): Range {
  const a = parseISO(r.from), b = parseISO(r.to)
  const wholeMonths = a.d === 1 && b.d === daysInMonth(b.y, b.m)
  if (wholeMonths) {
    const months = (b.y - a.y) * 12 + (b.m - a.m) + 1
    const s = addMonths(a.y, a.m, -months)
    const e = addMonths(a.y, a.m, -1)
    return { from: monthStart(s.y, s.m), to: monthEnd(e.y, e.m) }
  }
  const len = dayCount(r)
  return { from: shiftDays(r.from, -len), to: shiftDays(r.from, -1) }
}

export const inRange = (iso: string, r: Range) => iso >= r.from && iso <= r.to
