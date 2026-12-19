// Pure helpers that turn raw spreadsheet cells into dates and USD cents.
import { isValidDate, toISODate } from '../dates'

export type DateOrder = 'DMY' | 'MDY'
export type CellValue = string | number | boolean | Date | null | undefined

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
}
function monthFromName(s: string): number | undefined {
  const k = s.toLowerCase()
  return MONTHS[k.startsWith('sept') ? 'sept' : k.slice(0, 3)]
}
const fullYear = (y: number) => (y < 100 ? 2000 + y : y)

/** Excel serial day number → ISO date (1900 date system). */
export function excelSerialToISO(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 61 || serial > 80000) return null
  const ms = Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000
  const d = new Date(ms)
  return toISODate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

export type DateResult = { ok: true; iso: string } | { ok: false; error: string }

export function parseCellDate(value: CellValue, order: DateOrder = 'DMY'): DateResult {
  if (value === null || value === undefined || value === '') return { ok: false, error: 'Missing date' }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return { ok: false, error: 'Invalid date' }
    return { ok: true, iso: toISODate(value.getFullYear(), value.getMonth() + 1, value.getDate()) }
  }
  if (typeof value === 'number') {
    const iso = excelSerialToISO(value)
    return iso ? { ok: true, iso } : { ok: false, error: `“${value}” is not a date` }
  }
  let s = String(value).trim()
  // Drop a leading weekday ("Mon, ") and a trailing time ("00:00:00", "12:00 AM").
  s = s.replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i, '').replace(/[ T]\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*(am|pm)?Z?$/i, '').trim()
  if (/^\d+(\.\d+)?$/.test(s)) return parseCellDate(Number(s), order)

  let y: number | undefined, m: number | undefined, d: number | undefined
  let match: RegExpMatchArray | null
  if ((match = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) {
    y = +match[1]; m = +match[2]; d = +match[3]
  } else if ((match = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/))) {
    const a = +match[1], b = +match[2]
    y = fullYear(+match[3])
    if (a > 12 && b <= 12) { d = a; m = b }
    else if (b > 12 && a <= 12) { m = a; d = b }
    else if (order === 'DMY') { d = a; m = b }
    else { m = a; d = b }
  } else if ((match = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s\-/]+([A-Za-z]{3,9})\.?[\s\-/,]+(\d{2}|\d{4})$/))) {
    d = +match[1]; m = monthFromName(match[2]); y = fullYear(+match[3])
  } else if ((match = s.match(/^([A-Za-z]{3,9})\.?[\s\-/]+(\d{1,2})(?:st|nd|rd|th)?,?[\s\-/]+(\d{2}|\d{4})$/))) {
    m = monthFromName(match[1]); d = +match[2]; y = fullYear(+match[3])
  }
  if (y === undefined || m === undefined || d === undefined) return { ok: false, error: `“${String(value)}” is not a recognised date` }
  if (!isValidDate(y, m, d)) return { ok: false, error: `“${String(value)}” is not a valid calendar date` }
  return { ok: true, iso: toISODate(y, m, d) }
}

/**
 * Look at text dates like 01/12/2026 and decide day-first vs month-first.
 * Values with a part > 12 settle it; if none do, the result is ambiguous.
 */
export function detectDateOrder(values: CellValue[]): { order: DateOrder; ambiguous: boolean; textDates: number } {
  let dmy = 0, mdy = 0, text = 0
  for (const v of values) {
    if (typeof v !== 'string') continue
    const mt = v.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})/)
    if (!mt) continue
    text++
    const a = +mt[1], b = +mt[2]
    if (a > 12 && b <= 12) dmy++
    else if (b > 12 && a <= 12) mdy++
  }
  if (dmy > 0 && mdy === 0) return { order: 'DMY', ambiguous: false, textDates: text }
  if (mdy > 0 && dmy === 0) return { order: 'MDY', ambiguous: false, textDates: text }
  return { order: 'DMY', ambiguous: text > 0, textDates: text }
}

export type AmountResult =
  | { ok: true; cents: number; empty: boolean; warning?: string }
  | { ok: false; error: string; nonUsd?: boolean }

const NON_USD = /(៛|khr|riel|฿|thb|€|eur|£|gbp|¥|jpy|cny|rmb|vnd|₫)/i

/** Parse one amount cell as USD. Never converts currencies. */
export function parseCellAmount(value: CellValue): AmountResult {
  if (value === null || value === undefined) return { ok: true, cents: 0, empty: true }
  if (typeof value === 'boolean' || value instanceof Date) return { ok: false, error: 'not an amount' }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { ok: false, error: 'not a number' }
    if (value < 0) return { ok: false, error: `negative amount (${value})` }
    const cents = Math.round(value * 100)
    const rounded = Math.abs(value * 100 - cents) > 1e-6
    return { ok: true, cents, empty: false, warning: rounded ? `${value} rounded to ${(cents / 100).toFixed(2)}` : undefined }
  }
  const raw = value.trim()
  if (raw === '' || /^[-–—]$/.test(raw)) return { ok: true, cents: 0, empty: true }
  if (NON_USD.test(raw)) return { ok: false, error: `“${raw}” looks like a non-USD amount. MyFinance only stores USD and never converts currencies.`, nonUsd: true }
  let s = raw.replace(/usd/i, '').replace(/us\$/i, '').replace(/\$/g, '').replace(/,/g, '').replace(/\s+/g, '')
  if (/^\(.*\)$/.test(s) || s.startsWith('-')) return { ok: false, error: `negative amount (${raw})` }
  s = s.replace(/^\+/, '')
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return { ok: false, error: `“${raw}” is not a number` }
  return parseCellAmount(Number(s))
}

/** Header text that suggests the column is not in USD. */
export function headerLooksNonUsd(header: string): boolean {
  return NON_USD.test(header)
}
