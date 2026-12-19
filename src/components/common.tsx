import * as React from 'react'
import { ChevronLeft, ChevronRight, Inbox } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select } from '@/components/ui/input'
import { Spinner } from '@/components/ui/misc'
import { MONTH_NAMES, yearOptions, type PeriodFilter } from '@/lib/dates'
import { cn } from '@/lib/utils'

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function EmptyState({ icon: Icon = Inbox, title, description, action }: {
  icon?: React.ComponentType<{ className?: string }>; title: string; description?: string; action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
      <div className="rounded-full bg-secondary p-3"><Icon className="h-6 w-6 text-primary" /></div>
      <p className="font-medium">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function LoadingRows({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
      <Spinner /> {label}
    </div>
  )
}

export function Pagination({ page, pageSize, total, onPage, onPageSize }: {
  page: number; pageSize: number; total: number; onPage: (p: number) => void; onPageSize?: (n: number) => void
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1
  const end = Math.min(total, page * pageSize)
  return (
    <div className="flex flex-col items-center justify-between gap-2 border-t px-3 py-3 text-sm text-muted-foreground sm:flex-row">
      <span>{start}–{end} of {total}</span>
      <div className="flex items-center gap-2">
        {onPageSize && (
          <Select aria-label="Rows per page" className="h-8 w-[112px]" value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))}>
            {[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n} / page</option>)}
          </Select>
        )}
        <Button variant="outline" size="icon" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft /></Button>
        <span className="min-w-[64px] text-center">Page {page} / {pages}</span>
        <Button variant="outline" size="icon" aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)}><ChevronRight /></Button>
      </div>
    </div>
  )
}

export function PeriodSelect({ value, onChange, className, extraYears = [] }: {
  value: PeriodFilter; onChange: (v: PeriodFilter) => void; className?: string; extraYears?: number[]
}) {
  return (
    <div className={cn('flex gap-2', className)}>
      <Select aria-label="Month" className="w-[140px]" value={value.month} disabled={value.year === 'all'}
        onChange={(e) => onChange({ ...value, month: e.target.value === 'all' ? 'all' : Number(e.target.value) })}>
        <option value="all">All months</option>
        {MONTH_NAMES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
      </Select>
      <Select aria-label="Year" className="w-[110px]" value={value.year}
        onChange={(e) => onChange({ ...value, year: e.target.value === 'all' ? 'all' : Number(e.target.value) })}>
        <option value="all">All years</option>
        {yearOptions(extraYears).map((y) => <option key={y} value={y}>{y}</option>)}
      </Select>
    </div>
  )
}

export function StatCard({ label, value, hint, icon: Icon, tone = 'default' }: {
  label: string; value: string; hint?: string; icon?: React.ComponentType<{ className?: string }>; tone?: 'default' | 'green' | 'red' | 'blue'
}) {
  const toneCls = { default: 'bg-slate-100 text-slate-700', green: 'bg-green-100 text-green-700', red: 'bg-red-100 text-red-700', blue: 'bg-blue-100 text-blue-700' }[tone]
  return (
    <div className="rounded-xl border bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        {Icon && <span className={cn('rounded-lg p-1.5', toneCls)}><Icon className="h-4 w-4" /></span>}
      </div>
      <p className="tabular mt-2 text-2xl font-bold tracking-tight">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

// ------------------------------------------------------------ confirm dialog
type ConfirmOptions = { title: string; description?: React.ReactNode; confirmText?: string; destructive?: boolean }
type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>
const ConfirmContext = React.createContext<ConfirmFn>(async () => false)

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null)
  const confirm = React.useCallback<ConfirmFn>((opts) => new Promise((resolve) => setState({ ...opts, resolve })), [])
  const close = (v: boolean) => { state?.resolve(v); setState(null) }
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Dialog open={!!state} onOpenChange={(o) => !o && close(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{state?.title}</DialogTitle>
            {state?.description && <DialogDescription asChild><div>{state.description}</div></DialogDescription>}
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)}>Cancel</Button>
            <Button variant={state?.destructive ? 'destructive' : 'default'} onClick={() => close(true)}>{state?.confirmText ?? 'Confirm'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ConfirmContext.Provider>
  )
}

export const useConfirm = () => React.useContext(ConfirmContext)
