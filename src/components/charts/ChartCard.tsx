import * as React from 'react'
import { BarChart3, Table2 } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

/** Card with a title and a Chart / Table switch, so every chart also has a readable table view. */
export function ChartCard({ title, subtitle, children, table, className, action }: {
  title: string; subtitle?: string; children: React.ReactNode; table?: React.ReactNode; className?: string; action?: React.ReactNode
}) {
  const [asTable, setAsTable] = React.useState(false)
  return (
    <Card className={cn('flex flex-col', className)}>
      <div className="flex items-start justify-between gap-2 p-5 pb-2">
        <div className="min-w-0">
          <h3 className="font-semibold leading-tight">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {action}
          {table && (
            <div className="inline-flex rounded-md bg-muted p-0.5" role="group" aria-label="View">
              <button type="button" aria-pressed={!asTable} title="Chart" onClick={() => setAsTable(false)} className={cn('rounded p-1', !asTable ? 'bg-card shadow-sm' : 'text-muted-foreground')}><BarChart3 className="h-3.5 w-3.5" /></button>
              <button type="button" aria-pressed={asTable} title="Table" onClick={() => setAsTable(true)} className={cn('rounded p-1', asTable ? 'bg-card shadow-sm' : 'text-muted-foreground')}><Table2 className="h-3.5 w-3.5" /></button>
            </div>
          )}
        </div>
      </div>
      <div className="flex-1 px-5 pb-5">{asTable && table ? <div className="max-h-[300px] overflow-auto">{table}</div> : children}</div>
    </Card>
  )
}

export function ChartEmpty({ message = 'No data for this period yet.' }: { message?: string }) {
  return <div className="flex h-[240px] items-center justify-center text-sm text-muted-foreground">{message}</div>
}

/** Tooltip box that follows the theme. */
export function TooltipBox({ title, rows }: { title?: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="min-w-[150px] rounded-lg border bg-card px-3 py-2 text-xs shadow-md">
      {title && <p className="mb-1 font-semibold text-foreground">{title}</p>}
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            {r.color && <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: r.color }} />}
            {r.label}
          </span>
          <span className="tabular font-medium text-foreground">{r.value}</span>
        </div>
      ))}
    </div>
  )
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((i) => <span key={i.label} className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />{i.label}</span>)}
    </div>
  )
}

/** Compact axis label: 1250 → "$1.3k". */
export function axisMoney(dollars: number): string {
  const a = Math.abs(dollars)
  if (a >= 1000) return `$${(dollars / 1000).toFixed(a >= 10000 ? 0 : 1)}k`
  return `$${Math.round(dollars)}`
}
