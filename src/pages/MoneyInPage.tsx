import * as React from 'react'
import { toast } from 'sonner'
import { ArrowDownCircle, CalendarClock, Pencil, Plus, Repeat, Search, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/input'
import { Alert, Badge, Spinner, Tabs } from '@/components/ui/misc'
import { TBody, TD, TFoot, TH, THead, TR, Table } from '@/components/ui/table'
import { EmptyState, LoadingRows, PageHeader, Pagination, PeriodSelect, StatCard, useConfirm } from '@/components/common'
import { MoneyInput } from '@/components/MoneyInput'
import { useAuth } from '@/contexts/AuthContext'
import { useCategories } from '@/contexts/CategoriesContext'
import * as api from '@/lib/api'
import { MONTH_NAMES, formatDate, isValidISO, monthKey, monthLabel, parseISO, periodRange, todayISO, type PeriodFilter } from '@/lib/dates'
import { formatAmount, formatUSD, parseMoneyInput } from '@/lib/money'
import { pendingMonths, recurringDate } from '@/lib/recurring'
import type { IncomeTx, RecurringIncome } from '@/lib/types'
import { errorMessage } from '@/lib/utils'

type View = 'records' | 'monthly' | 'yearly'

export default function MoneyInPage() {
  const { dateFormat } = useAuth()
  const { income: categories, incomeName } = useCategories()
  const confirm = useConfirm()
  const now = parseISO(todayISO())
  const [rows, setRows] = React.useState<IncomeTx[] | null>(null)
  const [recurring, setRecurring] = React.useState<RecurringIncome[]>([])
  const [error, setError] = React.useState<string | null>(null)
  const [period, setPeriod] = React.useState<PeriodFilter>({ year: now.y, month: now.m })
  const [search, setSearch] = React.useState('')
  const [sortAsc, setSortAsc] = React.useState(false)
  const [view, setView] = React.useState<View>('records')
  const [page, setPage] = React.useState(1)
  const [pageSize, setPageSize] = React.useState(20)
  const [editing, setEditing] = React.useState<IncomeTx | 'new' | null>(null)
  const [recurringOpen, setRecurringOpen] = React.useState(false)
  const [confirming, setConfirming] = React.useState<{ rec: RecurringIncome; month: string } | null>(null)

  const load = React.useCallback(async () => {
    try {
      const [inc, rec] = await Promise.all([api.listIncome({ from: null, to: null }), api.listRecurring()])
      setRows(inc); setRecurring(rec); setError(null)
    } catch (e) { setError(errorMessage(e)) }
  }, [])
  React.useEffect(() => { void load() }, [load])
  React.useEffect(() => setPage(1), [period, search, sortAsc, view])

  const range = periodRange(period)
  const filtered = React.useMemo(() => {
    if (!rows) return []
    const q = search.trim().toLowerCase()
    return rows
      .filter((r) => (!range.from || r.transaction_date >= range.from) && (!range.to || r.transaction_date <= range.to))
      .filter((r) => !q || (r.remark ?? '').toLowerCase().includes(q) || incomeName(r.category_id).toLowerCase().includes(q))
      .sort((a, b) => (sortAsc ? 1 : -1) * (a.transaction_date.localeCompare(b.transaction_date) || a.created_at.localeCompare(b.created_at)))
  }, [rows, range.from, range.to, search, sortAsc, incomeName])

  const periodTotal = filtered.reduce((t, r) => t + r.amountCents, 0)
  const yearTotal = (rows ?? []).filter((r) => r.transaction_date.startsWith(String(now.y))).reduce((t, r) => t + r.amountCents, 0)
  const allTotal = (rows ?? []).reduce((t, r) => t + r.amountCents, 0)

  const grouped = React.useMemo(() => {
    const keyFn = view === 'monthly' ? (d: string) => monthKey(d) : (d: string) => d.slice(0, 4)
    const map = new Map<string, { count: number; byCat: Map<string, number>; total: number }>()
    for (const r of filtered) {
      const k = keyFn(r.transaction_date)
      const g = map.get(k) ?? { count: 0, byCat: new Map(), total: 0 }
      g.count++; g.total += r.amountCents
      g.byCat.set(r.category_id, (g.byCat.get(r.category_id) ?? 0) + r.amountCents)
      map.set(k, g)
    }
    return [...map.entries()].sort((a, b) => (sortAsc ? 1 : -1) * a[0].localeCompare(b[0]))
  }, [filtered, view, sortAsc])

  const pending = recurring.flatMap((r) => pendingMonths(r).map((month) => ({ rec: r, month })))

  async function onDelete(r: IncomeTx) {
    const ok = await confirm({
      title: 'Delete this income record?',
      description: `${formatDate(r.transaction_date, dateFormat)} · ${incomeName(r.category_id)} · ${formatUSD(r.amountCents)}. This can’t be undone.`,
      confirmText: 'Delete', destructive: true,
    })
    if (!ok) return
    try { await api.deleteIncome(r.id); toast.success('Income deleted'); void load() } catch (e) { toast.error(errorMessage(e)) }
  }

  async function onSkip(rec: RecurringIncome, month: string) {
    const ok = await confirm({ title: `Skip ${monthLabel(monthKey(month))}?`, description: 'No income record will be created for this month. You can still add one manually.', confirmText: 'Skip month' })
    if (!ok) return
    try { await api.skipRecurring(rec, month); void load() } catch (e) { toast.error(errorMessage(e)) }
  }

  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize)

  return (
    <>
      <PageHeader
        title="Money In"
        description="Salary and other income, in USD."
        actions={<>
          <Button variant="outline" onClick={() => setRecurringOpen(true)}><Repeat /> Recurring salary</Button>
          <Button onClick={() => setEditing('new')}><Plus /> Add income</Button>
        </>}
      />

      {pending.length > 0 && (
        <div className="mb-4 space-y-2">
          {pending.slice(0, 3).map(({ rec, month }) => (
            <div key={rec.id + month} className="flex flex-col gap-3 rounded-xl border border-green-200 bg-green-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <CalendarClock className="mt-0.5 h-5 w-5 text-primary" />
                <div className="text-sm">
                  <p className="font-medium">Recurring {incomeName(rec.category_id)} for {monthLabel(monthKey(month))} is waiting for your confirmation</p>
                  <p className="text-muted-foreground">{formatUSD(rec.amountCents)} on {formatDate(recurringDate(month, rec.day_of_month), dateFormat)}{rec.remark ? ` · ${rec.remark}` : ''}</p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => void onSkip(rec, month)}>Skip</Button>
                <Button size="sm" onClick={() => setConfirming({ rec, month })}>Review & confirm</Button>
              </div>
            </div>
          ))}
          {pending.length > 3 && <p className="text-xs text-muted-foreground">…and {pending.length - 3} more month(s) after these.</p>}
        </div>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <StatCard label={period.year === 'all' ? 'Income (all time)' : period.month === 'all' ? `Income in ${period.year}` : `Income in ${MONTH_NAMES[(period.month as number) - 1]} ${period.year}`} value={formatUSD(periodTotal)} hint={`${filtered.length} record(s)`} icon={ArrowDownCircle} tone="green" />
        <StatCard label={`Income in ${now.y}`} value={formatUSD(yearTotal)} />
        <StatCard label="Income (all time)" value={formatUSD(allTotal)} />
      </div>

      <Card>
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center lg:justify-between">
          <Tabs value={view} onChange={setView} options={[{ value: 'records', label: 'Records' }, { value: 'monthly', label: 'Monthly totals' }, { value: 'yearly', label: 'Yearly totals' }]} />
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Search remark or category" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8 sm:w-56" />
            </div>
            <PeriodSelect value={period} onChange={setPeriod} />
            <Select aria-label="Sort" className="sm:w-[150px]" value={sortAsc ? 'asc' : 'desc'} onChange={(e) => setSortAsc(e.target.value === 'asc')}>
              <option value="desc">Newest first</option>
              <option value="asc">Oldest first</option>
            </Select>
          </div>
        </div>

        {error ? <div className="p-4"><Alert variant="error">{error}</Alert></div>
          : rows === null ? <LoadingRows />
          : filtered.length === 0 ? (
            <EmptyState icon={ArrowDownCircle} title="No income for this period" description="Add your salary or other income to start tracking." action={<Button onClick={() => setEditing('new')}><Plus /> Add income</Button>} />
          ) : view === 'records' ? (
            <>
              <Table>
                <THead><TR><TH className="w-14">No.</TH><TH>Date</TH><TH>Category</TH><TH className="text-right">Amount ($)</TH><TH>Remark</TH><TH className="w-24 text-right">Actions</TH></TR></THead>
                <TBody>
                  {pageRows.map((r, i) => (
                    <TR key={r.id}>
                      <TD className="text-muted-foreground">{(page - 1) * pageSize + i + 1}</TD>
                      <TD>{formatDate(r.transaction_date, dateFormat)}</TD>
                      <TD><Badge variant="green">{incomeName(r.category_id)}</Badge>{r.recurring_id && <Repeat className="ml-1.5 inline h-3.5 w-3.5 text-muted-foreground" aria-label="From recurring salary" />}</TD>
                      <TD className="tabular text-right font-medium">{formatAmount(r.amountCents)}</TD>
                      <TD className="max-w-[320px] truncate text-muted-foreground" title={r.remark ?? ''}>{r.remark}</TD>
                      <TD className="text-right">
                        <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => setEditing(r)}><Pencil /></Button>
                        <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => void onDelete(r)}><Trash2 className="text-red-600" /></Button>
                      </TD>
                    </TR>
                  ))}
                </TBody>
                <TFoot><TR><TD colSpan={3}>Total ({filtered.length})</TD><TD className="tabular text-right">{formatAmount(periodTotal)}</TD><TD colSpan={2} /></TR></TFoot>
              </Table>
              <Pagination page={page} pageSize={pageSize} total={filtered.length} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1) }} />
            </>
          ) : (
            <Table>
              <THead><TR><TH>{view === 'monthly' ? 'Month' : 'Year'}</TH><TH className="text-right">Records</TH>{categories.map((c) => <TH key={c.id} className="text-right">{c.name}</TH>)}<TH className="text-right">Total ($)</TH></TR></THead>
              <TBody>
                {grouped.map(([k, g]) => (
                  <TR key={k}>
                    <TD className="font-medium">{view === 'monthly' ? monthLabel(k) : k}</TD>
                    <TD className="tabular text-right">{g.count}</TD>
                    {categories.map((c) => <TD key={c.id} className="tabular text-right">{g.byCat.get(c.id) ? formatAmount(g.byCat.get(c.id)!) : '–'}</TD>)}
                    <TD className="tabular text-right font-semibold">{formatAmount(g.total)}</TD>
                  </TR>
                ))}
              </TBody>
              <TFoot><TR><TD>Total</TD><TD className="tabular text-right">{filtered.length}</TD>{categories.map((c) => <TD key={c.id} className="tabular text-right">{formatAmount(filtered.filter((r) => r.category_id === c.id).reduce((t, r) => t + r.amountCents, 0))}</TD>)}<TD className="tabular text-right">{formatAmount(periodTotal)}</TD></TR></TFoot>
            </Table>
          )}
      </Card>

      <IncomeDialog key={editing === 'new' ? 'new' : editing?.id ?? 'none'} open={!!editing} record={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load() }} />
      <RecurringDialog open={recurringOpen} onClose={() => setRecurringOpen(false)} items={recurring} onChanged={load} />
      {confirming && <ConfirmRecurringDialog {...confirming} onClose={() => setConfirming(null)} onDone={() => { setConfirming(null); void load() }} />}
    </>
  )
}

export function IncomeDialog({ open, record, onClose, onSaved }: { open: boolean; record: IncomeTx | null; onClose: () => void; onSaved: () => void }) {
  const { income: categories } = useCategories()
  const active = categories.filter((c) => c.is_active || c.id === record?.category_id)
  const [date, setDate] = React.useState(record?.transaction_date ?? todayISO())
  const [categoryId, setCategoryId] = React.useState(record?.category_id ?? active[0]?.id ?? '')
  const [amount, setAmount] = React.useState(record ? (record.amountCents / 100).toFixed(2) : '')
  const [remark, setRemark] = React.useState(record?.remark ?? '')
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [busy, setBusy] = React.useState(false)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!isValidISO(date)) errs.date = 'Choose a valid date'
    if (!categoryId) errs.category = 'Choose a category'
    const m = parseMoneyInput(amount)
    if (!m.ok) errs.amount = m.error
    setErrors(errs)
    if (Object.keys(errs).length || !m.ok) return
    setBusy(true)
    try {
      const v = { transaction_date: date, category_id: categoryId, amountCents: m.cents, remark: remark.trim() || null }
      if (record) await api.updateIncome(record.id, v)
      else await api.createIncome(v)
      toast.success(record ? 'Income updated' : 'Income added')
      onSaved()
    } catch (err) { toast.error(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{record ? 'Edit income' : 'Add income'}</DialogTitle><DialogDescription>All amounts are in USD.</DialogDescription></DialogHeader>
        <form onSubmit={save} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date" htmlFor="inc-date" error={errors.date}><Input id="inc-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="Category" htmlFor="inc-cat" error={errors.category}>
              <Select id="inc-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {active.map((c) => <option key={c.id} value={c.id}>{c.name}{c.is_active ? '' : ' (inactive)'}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Amount ($)" htmlFor="inc-amount" error={errors.amount}><MoneyInput id="inc-amount" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Remark (optional)" htmlFor="inc-remark"><Textarea id="inc-remark" maxLength={500} value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="e.g. December salary" /></Field>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy && <Spinner />} {record ? 'Save changes' : 'Add income'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ConfirmRecurringDialog({ rec, month, onClose, onDone }: { rec: RecurringIncome; month: string; onClose: () => void; onDone: () => void }) {
  const { incomeName } = useCategories()
  const [date, setDate] = React.useState(recurringDate(month, rec.day_of_month))
  const [amount, setAmount] = React.useState((rec.amountCents / 100).toFixed(2))
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  async function submit() {
    const m = parseMoneyInput(amount)
    if (!m.ok) { setError(m.error); return }
    if (!isValidISO(date)) { setError('Choose a valid date'); return }
    setBusy(true)
    try {
      await api.confirmRecurring(rec, month, date, m.cents)
      toast.success(`${incomeName(rec.category_id)} for ${monthLabel(monthKey(month))} recorded`)
      onDone()
    } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Confirm {incomeName(rec.category_id)} for {monthLabel(monthKey(month))}</DialogTitle>
          <DialogDescription>Check the date and amount before the record is created.</DialogDescription>
        </DialogHeader>
        {error && <Alert variant="error">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date" htmlFor="rc-date"><Input id="rc-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Amount ($)" htmlFor="rc-amount"><MoneyInput id="rc-amount" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={busy}>{busy && <Spinner />} Confirm & record</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function RecurringDialog({ open, onClose, items, onChanged }: { open: boolean; onClose: () => void; items: RecurringIncome[]; onChanged: () => Promise<void> }) {
  const { income: categories, incomeName } = useCategories()
  const confirm = useConfirm()
  const now = parseISO(todayISO())
  const blank = { id: null as string | null, category_id: categories.find((c) => c.name === 'Salary')?.id ?? categories[0]?.id ?? '', amount: '', day: '1', start: `${now.y}-${String(now.m).padStart(2, '0')}`, remark: 'Monthly salary', active: true }
  const [form, setForm] = React.useState(blank)
  const [showForm, setShowForm] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  function edit(r: RecurringIncome) {
    setForm({ id: r.id, category_id: r.category_id, amount: (r.amountCents / 100).toFixed(2), day: String(r.day_of_month), start: r.start_month.slice(0, 7), remark: r.remark ?? '', active: r.is_active })
    setShowForm(true); setError(null)
  }

  async function save() {
    const m = parseMoneyInput(form.amount)
    const day = Number(form.day)
    if (!m.ok) { setError(m.error); return }
    if (!Number.isInteger(day) || day < 1 || day > 31) { setError('Day of month must be between 1 and 31'); return }
    if (!/^\d{4}-\d{2}$/.test(form.start)) { setError('Choose a start month'); return }
    setBusy(true)
    try {
      await api.saveRecurring(form.id, { category_id: form.category_id, amountCents: m.cents, day_of_month: day, remark: form.remark.trim() || null, start_month: `${form.start}-01`, is_active: form.active })
      toast.success('Recurring income saved')
      setShowForm(false); setError(null)
      await onChanged()
    } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }

  async function remove(r: RecurringIncome) {
    const ok = await confirm({ title: 'Delete this recurring income?', description: 'Income records already created from it are kept.', confirmText: 'Delete', destructive: true })
    if (!ok) return
    try { await api.deleteRecurring(r.id); await onChanged() } catch (e) { toast.error(errorMessage(e)) }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { onClose(); setShowForm(false) } }}>
      <DialogContent wide>
        <DialogHeader>
          <DialogTitle>Recurring monthly income</DialogTitle>
          <DialogDescription>Each month MyFinance asks you to confirm the record before creating it. Nothing is added automatically.</DialogDescription>
        </DialogHeader>
        {items.length === 0 && !showForm && <p className="text-sm text-muted-foreground">No recurring income yet.</p>}
        {items.length > 0 && (
          <Table>
            <THead><TR><TH>Category</TH><TH className="text-right">Amount</TH><TH>Day</TH><TH>Starts</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>
              {items.map((r) => (
                <TR key={r.id}>
                  <TD>{incomeName(r.category_id)}</TD>
                  <TD className="tabular text-right">{formatUSD(r.amountCents)}</TD>
                  <TD>{r.day_of_month}</TD>
                  <TD>{monthLabel(monthKey(r.start_month))}</TD>
                  <TD>{r.is_active ? <Badge variant="green">Active</Badge> : <Badge>Paused</Badge>}</TD>
                  <TD className="text-right">
                    <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => edit(r)}><Pencil /></Button>
                    <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => void remove(r)}><Trash2 className="text-red-600" /></Button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        {showForm ? (
          <div className="space-y-4 rounded-lg border bg-slate-50 p-4">
            {error && <Alert variant="error">{error}</Alert>}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Category" htmlFor="rec-cat">
                <Select id="rec-cat" value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}>
                  {categories.filter((c) => c.is_active || c.id === form.category_id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
              <Field label="Amount ($)" htmlFor="rec-amount"><MoneyInput id="rec-amount" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
              <Field label="Day of month" htmlFor="rec-day" hint="Days past the month’s end use the last day."><Input id="rec-day" type="number" min={1} max={31} value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })} /></Field>
              <Field label="First month" htmlFor="rec-start"><Input id="rec-start" type="month" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></Field>
            </div>
            <Field label="Remark" htmlFor="rec-remark"><Input id="rec-remark" maxLength={500} value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><Switch checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} label="Active" /> Active</label>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
              <Button onClick={() => void save()} disabled={busy}>{busy && <Spinner />} Save</Button>
            </div>
          </div>
        ) : (
          <div><Button variant="outline" onClick={() => { setForm(blank); setShowForm(true); setError(null) }}><Plus /> Add recurring income</Button></div>
        )}
      </DialogContent>
    </Dialog>
  )
}
