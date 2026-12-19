export type BudgetStatus = 'none' | 'normal' | 'approaching' | 'almost' | 'exceeded'

export const STATUS_LABEL: Record<BudgetStatus, string> = {
  none: 'No budget',
  normal: 'Normal',
  approaching: 'Approaching budget',
  almost: 'Almost reached',
  exceeded: 'Budget exceeded',
}

/** Utilization % (null when there is no budget). A $0 budget with spending counts as exceeded. */
export function utilization(spentCents: number, budgetCents: number | null | undefined): number | null {
  if (budgetCents === null || budgetCents === undefined) return null
  if (budgetCents === 0) return spentCents > 0 ? Infinity : 0
  return (spentCents / budgetCents) * 100
}

/** Below 70% normal · 70–89% approaching · 90–99% almost reached · 100%+ exceeded. */
export function budgetStatus(pct: number | null): BudgetStatus {
  if (pct === null) return 'none'
  if (pct >= 100) return 'exceeded'
  if (pct >= 90) return 'almost'
  if (pct >= 70) return 'approaching'
  return 'normal'
}

export function formatUtilization(pct: number | null): string {
  if (pct === null) return '—'
  if (!Number.isFinite(pct)) return '> 100%'
  return `${pct.toFixed(pct < 10 ? 1 : 0)}%`
}
