import * as React from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowUpCircle, CalendarDays, Pencil, Plus, Search, Tags, Trash2, TrendingUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, Input, Label, Select, Textarea } from '@/components/ui/input'
import { Alert, Badge, Spinner, Tabs } from '@/components/ui/misc'
import { TBody, TD, TFoot, TH, THead, TR, Table } from '@/components/ui/table'
import { EmptyState, LoadingRows, PageHeader, Pagination, PeriodSelect, StatCard, useConfirm } from '@/components/common'
import { CategoryManager } from '@/components/CategoryManager'
import { useAuth } from '@/contexts/AuthContext'
import { useCategories } from '@/contexts/CategoriesContext'
import * as api from '@/lib/api'
import { MONTH_NAMES, formatDate, isValidISO, monthLabel, parseISO, periodRange, todayISO, type PeriodFilter } from '@/lib/dates'
import { aggregateEntries, columnTotals, parseExpenseCell, visibleColumns, type AggregateRow } from '@/lib/expenses'
import { formatAmount, formatUSD } from '@/lib/money'
import type { ExpenseEntry } from '@/lib/types'
import { cn, errorMessage } from '@/lib/utils'

type View = 'records' | 'daily' | 'monthly' | 'yearly'
type Sort = 'date_desc' | 'date_asc' | 'total_desc' | 'total_asc'

export default function MoneyOutPage() {
  const { dateFormat } = useAuth()
  const { expense: categories } = useCategories()
  const confirm = useConfirm()
  const now = parseISO(todayISO())
  const [period, setPeriod] = React.useState<PeriodFilter>({ year: now.y, month: now.m })
  const [entries, setEntries] = React.useState<ExpenseEntry[] | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [view, setView] = React.useState<View>('records')
  const [sort, setSort] = React.useState<Sort>('date_desc')
  const [search, setSearch] = React.useState('')
  const [page, setPage] = React.useState(1)
  const [pageSize, setPageSize] = React.useState(20)
  const [editing, setEditing] = React.useState<ExpenseEntry | 'new' | null>(null)
  const [catsOpen, setCatsOpen] = React.useState(false)
  // Opened from a reminder notification: go straight to "Add expense".
  const [params, setParams] = useSearchParams()
  React.useEffect(() => {
    if (params.get('new') === '1') { setEditing('new'); params.delete('new'); setParams(params, { replace: true }) }
  }, [params, setParams])

  const range = periodRange(period)
  const load = React.useCallback(async () => {
    setEntries(null)
    try { setEntries(await api.listExpenseEntries(range)); setError(null) } catch (e) { setError(errorMessage(e)); setEntries([]) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.from, range.to])
  React.useEffect(() => { void load() }, [load])
  React.useEffect(() => setPage(1), [period, view, sort, search])

  const columns = React.useMemo(() => visibleColumns(categories, entries ?? []), [categories, entries])

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!entries) return []
    return entries.filter((e) => !q
      || formatDate(e.entry_date, dateFormat).includes(q)
      || e.entry_date.includes(q)
      || (e.remark ?? '').toLowerCase().includes(q))
  }, [entries, search, dateFormat])

  const rows: (ExpenseEntry | AggregateRow)[] = React.useMemo(() => {
    const base = view === 'records' ? [...filtered] : aggregateEntries(filtered, view)
    const keyOf = (r: ExpenseEntry | AggregateRow) => ('entry_date' in r ? r.entry_date + r.created_at : r.key)
    base.sort((a, b) => {
      if (sort === 'total_desc') return b.totalCents - a.totalCents || keyOf(b).localeCompare(keyOf(a))
      if (sort === 'total_asc') return a.totalCents - b.totalCents || keyOf(a).localeCompare(keyOf(b))
      return (sort === 'date_asc' ? 1 : -1) * keyOf(a).localeCompare(keyOf(b))
    })
    return base
  }, [filtered, view, sort])

  const totals = columnTotals(filtered)
  const grandTotal = filtered.reduce((t, e) => t + e.totalCents, 0)
  const days = aggregateEntries(filtered, 'daily')
  const topDay = days.reduce<AggregateRow | null>((m, d) => (!m || d.totalCents > m.totalCents ? d : m), null)
  const periodName = period.year === 'all' ? 'all time' : period.month === 'all' ? String(period.year) : `${MONTH_NAMES[(period.month as number) - 1]} ${period.year}`

  async function onDelete(e: ExpenseEntry) {
    const ok = await confirm({
      title: 'Delete this expense record?',
      description: `${formatDate(e.entry_date, dateFormat)} · ${formatUSD(e.totalCents)} across ${Object.keys(e.items).length} categor${Object.keys(e.items).length === 1 ? 'y' : 'ies'}. This can’t be undone.`,
      confirmText: 'Delete', destructive: true,
    })
    if (!ok) return
    try { await api.deleteExpenseEntry(e.id); toast.success('Expense deleted'); void load() } catch (err) { toast.error(errorMessage(err)) }
  }

  const pageRows = rows.slice((page - 1) * pageSize, page * pageSize)
  const firstColLabel = view === 'records' ? 'Date' : view === 'daily' ? 'Day' : view === 'monthly' ? 'Month' : 'Year'
  const labelFor = (r: ExpenseEntry | AggregateRow) =>
    'entry_date' in r ? formatDate(r.entry_date, dateFormat)
      : view === 'daily' ? formatDate(r.key, dateFormat) : view === 'monthly' ? monthLabel(r.key) : r.key

  return (
    <>
      <PageHeader
        title="Money Out"
        description="Your expenses in the Excel-style layout, in USD."
        actions={<>
          <Button variant="outline" onClick={() => setCatsOpen(true)}><Tags /> Categories</Button>
          <Button onClick={() => setEditing('new')}><Plus /> Add expense</Button>
        </>}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <StatCard label={`Spent in ${periodName}`} value={formatUSD(grandTotal)} hint={`${filtered.length} record(s)`} icon={ArrowUpCircle} tone="red" />
        <StatCard label="Days with spending" value={String(days.length)} hint={days.length ? `Average ${formatUSD(Math.round(grandTotal / days.length))} per spending day` : undefined} icon={CalendarDays} />
        <StatCard label="Highest spending day" value={topDay ? formatUSD(topDay.totalCents) : '–'} hint={topDay ? formatDate(topDay.key, dateFormat) : undefined} icon={TrendingUp} />
      </div>

      <Card>
        <div className="flex flex-col gap-3 border-b p-4 xl:flex-row xl:items-center xl:justify-between">
          <Tabs value={view} onChange={setView} options={[
            { value: 'records', label: 'Records' }, { value: 'daily', label: 'Daily' },
            { value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' },
          ]} />
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Search date or remark" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8 sm:w-52" />
            </div>
            <PeriodSelect value={period} onChange={setPeriod} />
            <Select aria-label="Sort" className="sm:w-[170px]" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="date_desc">Date: newest first</option>
              <option value="date_asc">Date: oldest first</option>
              <option value="total_desc">Total: highest first</option>
              <option value="total_asc">Total: lowest first</option>
            </Select>
          </div>
        </div>

        {error ? <div className="p-4"><Alert variant="error">{error}</Alert></div>
          : entries === null ? <LoadingRows />
          : filtered.length === 0 ? (
            <EmptyState icon={ArrowUpCircle} title={search ? 'No records match your search' : `No expenses in ${periodName}`}
              description="Add today’s spending, or import your Excel records from the Excel Import / Export page."
              action={<Button onClick={() => setEditing('new')}><Plus /> Add expense</Button>} />
          ) : (
            <>
              <Table wrapperClassName="max-h-[65vh]">
                <THead className="sticky top-0 z-10">
                  <TR>
                    {view === 'records' && <TH className="w-12">No.</TH>}
                    <TH className="sticky left-0 z-10 bg-muted">{firstColLabel}</TH>
                    {view !== 'records' && <TH className="text-right">Records</TH>}
                    {columns.map((c) => <TH key={c.id} className="text-right">{c.name}{!c.is_active && <span className="ml-1 normal-case text-muted-foreground">(inactive)</span>}</TH>)}
                    <TH className="text-right text-foreground">Total</TH>
                    {view === 'records' && <TH>Remark</TH>}
                    {view === 'records' && <TH className="text-right">Actions</TH>}
                  </TR>
                </THead>
                <TBody>
                  {pageRows.map((r, i) => (
                    <TR key={'id' in r ? r.id : r.key} className="group">
                      {view === 'records' && <TD className="text-muted-foreground">{(page - 1) * pageSize + i + 1}</TD>}
                      <TD className="sticky left-0 bg-card font-medium group-hover:bg-muted">
                        {labelFor(r)}
                        {'import_batch_id' in r && r.import_batch_id && <Badge variant="blue" className="ml-2">Imported</Badge>}
                      </TD>
                      {view !== 'records' && <TD className="tabular text-right text-muted-foreground">{'count' in r ? r.count : ''}</TD>}
                      {columns.map((c) => (
                        <TD key={c.id} className={cn('tabular text-right', !r.items[c.id] && 'text-muted-foreground/40')}>
                          {r.items[c.id] ? formatAmount(r.items[c.id]) : '0.00'}
                        </TD>
                      ))}
                      <TD className="tabular text-right font-semibold">{formatAmount(r.totalCents)}</TD>
                      {view === 'records' && 'remark' in r && <TD className="max-w-[260px] truncate text-muted-foreground" title={r.remark ?? ''}>{r.remark}</TD>}
                      {view === 'records' && 'id' in r && (
                        <TD className="text-right">
                          <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => setEditing(r)}><Pencil /></Button>
                          <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => void onDelete(r)}><Trash2 className="text-red-600" /></Button>
                        </TD>
                      )}
                    </TR>
                  ))}
                </TBody>
                <TFoot className="sticky bottom-0">
                  <TR>
                    {view === 'records' && <TD />}
                    <TD className="sticky left-0 bg-green-50">Total</TD>
                    {view !== 'records' && <TD className="tabular text-right">{filtered.length}</TD>}
                    {columns.map((c) => <TD key={c.id} className="tabular text-right">{formatAmount(totals[c.id] ?? 0)}</TD>)}
                    <TD className="tabular text-right">{formatAmount(grandTotal)}</TD>
                    {view === 'records' && <TD colSpan={2} />}
                  </TR>
                </TFoot>
              </Table>
              <Pagination page={page} pageSize={pageSize} total={rows.length} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1) }} />
            </>
          )}
      </Card>

      {editing && (
        <ExpenseDialog
          key={editing === 'new' ? 'new' : editing.id}
          entry={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(again) => { if (!again) setEditing(null); void load() }}
        />
      )}

      <Dialog open={catsOpen} onOpenChange={setCatsOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Expense categories</DialogTitle><DialogDescription>Add, rename, reorder or deactivate the columns of your expense table.</DialogDescription></DialogHeader>
          <CategoryManager kind="expense" />
        </DialogContent>
      </Dialog>
    </>
  )
}

export function ExpenseDialog({ entry, onClose, onSaved }: { entry: ExpenseEntry | null; onClose: () => void; onSaved: (addAnother: boolean) => void }) {
  const { expense: categories } = useCategories()
  const shown = categories.filter((c) => c.is_active || (entry?.items[c.id] ?? 0) > 0)
  const [date, setDate] = React.useState(entry?.entry_date ?? todayISO())
  const [remark, setRemark] = React.useState(entry?.remark ?? '')
  const [cells, setCells] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(shown.map((c) => [c.id, entry?.items[c.id] ? (entry.items[c.id] / 100).toFixed(2) : ''])))
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  const parsed = Object.fromEntries(shown.map((c) => [c.id, parseExpenseCell(cells[c.id] ?? '')]))
  const total = Object.values(parsed).reduce((t, p) => t + (p.ok ? p.cents : 0), 0)
  const hasCellError = Object.values(parsed).some((p) => !p.ok)

  async function save(addAnother: boolean) {
    setError(null)
    if (!isValidISO(date)) { setError('Choose a valid date.'); return }
    if (hasCellError) { setError('Fix the highlighted amounts.'); return }
    if (total <= 0) { setError('Enter at least one amount greater than $0.00.'); return }
    const items: Record<string, number> = {}
    for (const [id, p] of Object.entries(parsed)) if (p.ok && p.cents > 0) items[id] = p.cents
    setBusy(true)
    try {
      await api.saveExpenseEntry(entry?.id ?? null, date, remark.trim() || null, items)
      toast.success(entry ? 'Expense updated' : `Expense of ${formatUSD(total)} added`)
      if (addAnother) {
        setCells(Object.fromEntries(shown.map((c) => [c.id, ''])))
        setRemark('')
      }
      onSaved(addAnother)
    } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide>
        <DialogHeader>
          <DialogTitle>{entry ? 'Edit expense record' : 'Add expense record'}</DialogTitle>
          <DialogDescription>Fill in any categories you spent on (USD). Empty boxes count as $0.00. Type <code className="rounded bg-muted px-1">2+1.5</code> to add up several purchases.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); void save(false) }} className="space-y-4" noValidate>
          {error && <Alert variant="error">{error}</Alert>}
          <Field label="Date" htmlFor="exp-date" className="sm:max-w-[220px]">
            <Input id="exp-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
            {shown.map((c) => {
              const p = parsed[c.id]
              return (
                <div key={c.id} className="space-y-1">
                  <Label htmlFor={`cell-${c.id}`} className="text-xs text-muted-foreground">{c.name}{!c.is_active && ' (inactive)'}</Label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
                    <Input id={`cell-${c.id}`} inputMode="decimal" autoComplete="off" placeholder="0.00"
                      className="pl-6 text-right tabular" value={cells[c.id] ?? ''} aria-invalid={!p.ok}
                      onChange={(e) => setCells({ ...cells, [c.id]: e.target.value })} />
                  </div>
                  {!p.ok && <p className="text-xs text-destructive">{p.error}</p>}
                </div>
              )
            })}
          </div>
          <div className="flex items-center justify-between rounded-lg bg-green-50 px-4 py-3">
            <span className="text-sm font-medium">Total</span>
            <span className="tabular text-xl font-bold text-primary">{formatUSD(total)}</span>
          </div>
          <Field label="Remark (optional)" htmlFor="exp-remark">
            <Textarea id="exp-remark" maxLength={500} value={remark} onChange={(e) => setRemark(e.target.value)} />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            {!entry && <Button variant="secondary" disabled={busy} onClick={() => void save(true)}>Save & add another</Button>}
            <Button type="submit" disabled={busy}>{busy && <Spinner />} {entry ? 'Save changes' : 'Save expense'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
