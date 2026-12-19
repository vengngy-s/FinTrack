import { addMonths, daysInMonth, monthStart, monthsBetween, parseISO, todayISO, toISODate } from './dates'
import type { RecurringIncome } from './types'

/** First-of-month dates (oldest first) that still need confirming or skipping. */
export function pendingMonths(r: Pick<RecurringIncome, 'is_active' | 'start_month' | 'last_handled_month'>, today = todayISO()): string[] {
  if (!r.is_active) return []
  let start = r.start_month
  if (r.last_handled_month) {
    const { y, m } = parseISO(r.last_handled_month)
    const next = addMonths(y, m, 1)
    const nextISO = monthStart(next.y, next.m)
    if (nextISO > start) start = nextISO
  }
  const t = parseISO(today)
  const end = monthStart(t.y, t.m)
  if (start > end) return []
  return monthsBetween(start, end)
}

/** The record date for a month, e.g. day 31 in February → 28/29 Feb. */
export function recurringDate(month: string, day: number): string {
  const { y, m } = parseISO(month)
  return toISODate(y, m, Math.min(day, daysInMonth(y, m)))
}
