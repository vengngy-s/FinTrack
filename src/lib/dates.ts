// Dates are stored as plain calendar dates "YYYY-MM-DD" (no time zone),
// so a record dated 01/12/2026 is never shifted to 30/11 by time zones.

export type DateFormat = 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD'

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
export const MONTH_SHORT = MONTH_NAMES.map((m) => m.slice(0, 3))

const pad = (n: number) => String(n).padStart(2, '0')

export function toISODate(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)}`
}

export function todayISO(): string {
  const now = new Date()
  return toISODate(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

export function parseISO(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return { y, m, d }
}

export function isValidDate(y: number, m: number, d: number): boolean {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1) return false
  return d <= daysInMonth(y, m)
}

export function isValidISO(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const { y, m, d } = parseISO(iso)
  return isValidDate(y, m, d)
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export function formatDate(iso: string | null | undefined, fmt: DateFormat = 'DD/MM/YYYY'): string {
  if (!iso) return ''
  const { y, m, d } = parseISO(iso)
  if (fmt === 'MM/DD/YYYY') return `${pad(m)}/${pad(d)}/${y}`
  if (fmt === 'YYYY-MM-DD') return `${y}-${pad(m)}-${pad(d)}`
  return `${pad(d)}/${pad(m)}/${y}`
}

export function monthStart(y: number, m: number): string {
  return toISODate(y, m, 1)
}

export function monthEnd(y: number, m: number): string {
  return toISODate(y, m, daysInMonth(y, m))
}

/** "2026-12" */
export function monthKey(iso: string): string {
  return iso.slice(0, 7)
}

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return `${MONTH_SHORT[m - 1]} ${y}`
}

export function addMonths(y: number, m: number, delta: number): { y: number; m: number } {
  const idx = y * 12 + (m - 1) + delta
  return { y: Math.floor(idx / 12), m: (idx % 12) + 1 }
}

/** First-of-month ISO dates from start to end inclusive. */
export function monthsBetween(startISO: string, endISO: string): string[] {
  const s = parseISO(startISO)
  const e = parseISO(endISO)
  const out: string[] = []
  let cur = { y: s.y, m: s.m }
  let guard = 0
  while ((cur.y < e.y || (cur.y === e.y && cur.m <= e.m)) && guard++ < 1200) {
    out.push(monthStart(cur.y, cur.m))
    cur = addMonths(cur.y, cur.m, 1)
  }
  return out
}

export type PeriodFilter = { year: number | 'all'; month: number | 'all' }

/** Inclusive [from, to] date range for a month/year filter; null = no limit. */
export function periodRange(f: PeriodFilter): { from: string | null; to: string | null } {
  if (f.year === 'all') return { from: null, to: null }
  if (f.month === 'all') return { from: toISODate(f.year, 1, 1), to: toISODate(f.year, 12, 31) }
  return { from: monthStart(f.year, f.month), to: monthEnd(f.year, f.month) }
}

export function yearOptions(extraYears: number[] = []): number[] {
  const now = new Date().getFullYear()
  const set = new Set<number>([now - 2, now - 1, now, now + 1, ...extraYears])
  return [...set].sort((a, b) => b - a)
}
