import { AlertOctagon, AlertTriangle, CheckCircle2, MinusCircle, XCircle } from 'lucide-react'
import { STATUS_COLORS } from '@/hooks/useChartTheme'
import type { BudgetLine } from '@/lib/analytics'
import { STATUS_LABEL, formatUtilization, type BudgetStatus } from '@/lib/budget'
import { cn } from '@/lib/utils'

export const STATUS_STYLE: Record<BudgetStatus, { color: string; Icon: typeof CheckCircle2 }> = {
  none: { color: '#94a3b8', Icon: MinusCircle },
  normal: { color: STATUS_COLORS.good, Icon: CheckCircle2 },
  approaching: { color: STATUS_COLORS.warning, Icon: AlertTriangle },
  almost: { color: STATUS_COLORS.serious, Icon: AlertOctagon },
  exceeded: { color: STATUS_COLORS.critical, Icon: XCircle },
}

/** Status shown with an icon and words, never colour alone. */
export function StatusBadge({ status, className }: { status: BudgetStatus; className?: string }) {
  const { color, Icon } = STATUS_STYLE[status]
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium', className)}>
      <Icon className="h-3.5 w-3.5" style={{ color }} /> {STATUS_LABEL[status]}
    </span>
  )
}

export function UtilizationBar({ line }: { line: BudgetLine }) {
  const pct = line.pct === null ? 0 : Number.isFinite(line.pct) ? line.pct : 100
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={formatUtilization(line.pct)}>
      <div className="h-2 rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: STATUS_STYLE[line.status].color }} />
    </div>
  )
}

