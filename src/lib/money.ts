// All money is USD. Internally amounts are handled as integer cents
// to avoid floating-point errors (0.1 + 0.2 !== 0.3).

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Convert a database numeric (e.g. 12.5 or "12.50") to integer cents. */
export function toCents(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.round(n * 100)
}

/** Cents → number with 2 decimals for sending to the database (12.5 → 12.5). */
export function fromCents(cents: number): number {
  return Math.round(cents) / 100
}

/** Format cents as USD: 125000 → "$1,250.00", -2000 → "-$20.00". */
export function formatUSD(cents: number): string {
  return usd.format(fromCents(cents))
}

/** Format cents without the $ sign (for table cells): 1500 → "15.00". */
export function formatAmount(cents: number): string {
  return (fromCents(cents)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export type ParsedMoney = { ok: true; cents: number } | { ok: false; error: string }

/**
 * Parse what a user typed into an amount box.
 * Accepts "12", "12.5", "12.50", "$1,250.00". Empty → 0 when allowEmpty.
 */
export function parseMoneyInput(raw: string, opts: { allowEmpty?: boolean; allowZero?: boolean } = {}): ParsedMoney {
  const s = raw.trim().replace(/^\$/, '').replace(/,/g, '').trim()
  if (s === '') {
    return opts.allowEmpty ? { ok: true, cents: 0 } : { ok: false, error: 'Amount is required' }
  }
  if (s.startsWith('-')) return { ok: false, error: 'Amount can’t be negative' }
  if (!/^\d+(\.\d{0,2})?$/.test(s) && !/^\.\d{1,2}$/.test(s)) {
    if (/^\d*\.\d{3,}$/.test(s)) return { ok: false, error: 'Use at most 2 decimal places' }
    return { ok: false, error: 'Enter a valid number' }
  }
  const [whole, frac = ''] = s.split('.')
  const cents = Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2))
  if (cents > 99_999_999_999) return { ok: false, error: 'Amount is too large' }
  if (cents === 0 && !opts.allowZero && !opts.allowEmpty) return { ok: false, error: 'Amount must be greater than $0.00' }
  return { ok: true, cents }
}

export function sumCents(values: number[]): number {
  let t = 0
  for (const v of values) t += v
  return t
}
