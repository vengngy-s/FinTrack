// Financial calculation rules used everywhere in the app.
// Savings transfers are NEVER counted as income or expenses.

export interface FinanceTotals {
  incomeCents: number
  expenseCents: number
  contributionCents: number
  withdrawalCents: number
  openingBalanceCents?: number
}

export interface FinanceSummary {
  totalIncome: number
  totalExpenses: number
  totalContributions: number
  totalWithdrawals: number
  savingsBalance: number
  availableBalance: number
  /** Percentage (e.g. 16.67) or null when income is zero (display "N/A"). */
  savingsRate: number | null
  /** Expenses / income × 100, or null when income is zero. */
  expenseToIncome: number | null
}

export function summarize(t: FinanceTotals): FinanceSummary {
  const opening = t.openingBalanceCents ?? 0
  const savingsBalance = t.contributionCents - t.withdrawalCents
  const availableBalance = opening + t.incomeCents - t.expenseCents - t.contributionCents + t.withdrawalCents
  const savingsRate = t.incomeCents === 0 ? null : (t.contributionCents / t.incomeCents) * 100
  const expenseToIncome = t.incomeCents === 0 ? null : (t.expenseCents / t.incomeCents) * 100
  return {
    totalIncome: t.incomeCents,
    totalExpenses: t.expenseCents,
    totalContributions: t.contributionCents,
    totalWithdrawals: t.withdrawalCents,
    savingsBalance,
    availableBalance,
    savingsRate,
    expenseToIncome,
  }
}

export function formatPercent(value: number | null, digits = 1): string {
  if (value === null || !Number.isFinite(value)) return 'N/A'
  return `${value.toFixed(digits)}%`
}

export interface SavingsTx {
  transaction_date: string
  transaction_type: 'contribution' | 'withdrawal'
  amountCents: number
}

/**
 * Lowest end-of-day savings balance if `candidate` were added (or replaced `replaceId`).
 * Mirrors the database rule so the user gets the message before saving.
 */
export function lowestSavingsBalance(rows: SavingsTx[]): { minBalance: number; date: string | null } {
  const byDay = new Map<string, number>()
  for (const r of rows) {
    const signed = r.transaction_type === 'contribution' ? r.amountCents : -r.amountCents
    byDay.set(r.transaction_date, (byDay.get(r.transaction_date) ?? 0) + signed)
  }
  const days = [...byDay.keys()].sort()
  let running = 0
  let min = Infinity
  let minDate: string | null = null
  for (const d of days) {
    running += byDay.get(d)!
    if (running < min) {
      min = running
      minDate = d
    }
  }
  return { minBalance: days.length ? min : 0, date: minDate }
}
