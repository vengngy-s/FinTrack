import * as React from 'react'
import { toast } from 'sonner'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select } from '@/components/ui/input'
import { Spinner } from '@/components/ui/misc'
import { PeriodFilter, type PeriodValue } from '@/components/PeriodFilter'
import { useAuth } from '@/contexts/AuthContext'
import { useCategories } from '@/contexts/CategoriesContext'
import { MONTH_NAMES, monthEnd, monthStart, parseISO, todayISO, yearOptions } from '@/lib/dates'
import { presetRange } from '@/lib/periods'
import { cn, errorMessage } from '@/lib/utils'
import { runExport, type ExportKind } from './exporters'

const OPTIONS: { id: ExportKind; title: string; desc: string }[] = [
  { id: 'full', title: 'Full financial report', desc: 'Summary, Analytics, Expenses, Income, Savings and Budgets sheets. Also a good backup.' },
  { id: 'expenses_all', title: 'All expense records', desc: 'Your wide-column layout with a Total row.' },
  { id: 'expenses_month', title: 'Monthly expenses', desc: 'One month in the wide-column layout.' },
  { id: 'expenses_year', title: 'Yearly expenses', desc: 'One year in the wide-column layout.' },
  { id: 'income', title: 'Income records', desc: 'Date, category, amount and remark.' },
  { id: 'savings', title: 'Savings records', desc: 'Contributions and withdrawals with a running balance.' },
  { id: 'budgets', title: 'Budget records', desc: 'Every monthly budget with actual spending and utilization.' },
  { id: 'analytics', title: 'Financial analytics summary', desc: 'Totals, category breakdown, monthly statistics and descriptive statistics for a period.' },
]

export function ExportPanel() {
  const { profile, dateFormat } = useAuth()
  const { expense, income } = useCategories()
  const t = parseISO(todayISO())
  const [kind, setKind] = React.useState<ExportKind>('full')
  const [year, setYear] = React.useState(t.y)
  const [month, setMonth] = React.useState(t.m)
  const [period, setPeriod] = React.useState<PeriodValue>({ preset: 'all_time', custom: { from: monthStart(t.y, t.m), to: monthEnd(t.y, t.m) } })
  const [busy, setBusy] = React.useState(false)

  async function go() {
    setBusy(true)
    try {
      const range = kind === 'full' || kind === 'analytics' ? (period.preset === 'all_time' ? undefined : presetRange(period.preset, todayISO(), period.custom)) : undefined
      const file = await runExport(kind, { profile, expenseCats: expense, incomeCats: income, dateFormat }, { year, month, range })
      toast.success(`Downloaded ${file}`)
    } catch (e) { toast.error(errorMessage(e)) } finally { setBusy(false) }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Download className="h-4 w-4" /> Export to Excel</CardTitle>
        <CardDescription>All amounts are exported as USD numbers and dates as real Excel dates. Exported expense files can be imported again.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
          {OPTIONS.map((o) => (
            <label key={o.id} className={cn('flex cursor-pointer gap-3 rounded-lg border p-3 text-sm', kind === o.id && 'border-primary bg-green-50')}>
              <input type="radio" name="export" className="mt-0.5 accent-green-700" checked={kind === o.id} onChange={() => setKind(o.id)} />
              <span><span className="font-medium">{o.title}</span><br /><span className="text-muted-foreground">{o.desc}</span></span>
            </label>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {kind === 'expenses_month' && (
            <Select aria-label="Month" className="sm:w-[150px]" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {MONTH_NAMES.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
            </Select>
          )}
          {(kind === 'expenses_month' || kind === 'expenses_year') && (
            <Select aria-label="Year" className="sm:w-[110px]" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {yearOptions().map((y) => <option key={y} value={y}>{y}</option>)}
            </Select>
          )}
          {(kind === 'full' || kind === 'analytics') && (
            <div className="flex items-center gap-2"><span className="text-sm text-muted-foreground">Summary period:</span><PeriodFilter value={period} onChange={setPeriod} /></div>
          )}
          <Button className="sm:ml-auto" disabled={busy} onClick={() => void go()}>{busy ? <Spinner /> : <Download />} Download .xlsx</Button>
        </div>
      </CardContent>
    </Card>
  )
}
