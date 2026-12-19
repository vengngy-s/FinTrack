import * as React from 'react'
import { toast } from 'sonner'
import { ArrowDownToLine, ArrowUpFromLine, Pencil, PiggyBank, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/input'
import { Alert, Badge, Spinner } from '@/components/ui/misc'
import { TBody, TD, TFoot, TH, THead, TR, Table } from '@/components/ui/table'
import { EmptyState, LoadingRows, PageHeader, Pagination, StatCard, useConfirm } from '@/components/common'
import { MoneyInput } from '@/components/MoneyInput'
import { useAuth } from '@/contexts/AuthContext'
import * as api from '@/lib/api'
import { formatDate, isValidISO, todayISO } from '@/lib/dates'
import { lowestSavingsBalance } from '@/lib/finance'
import { formatAmount, formatUSD, parseMoneyInput } from '@/lib/money'
import type { SavingsRow, SavingsType } from '@/lib/types'
import { errorMessage } from '@/lib/utils'

export default function SavingsPage() {
  const { dateFormat } = useAuth()
  const confirm = useConfirm()
  const [rows, setRows] = React.useState<SavingsRow[] | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [from, setFrom] = React.useState('')
  const [to, setTo] = React.useState('')
  const [type, setType] = React.useState<'all' | SavingsType>('all')
  const [page, setPage] = React.useState(1)
  const [pageSize, setPageSize] = React.useState(20)
  const [editing, setEditing] = React.useState<SavingsRow | 'contribution' | 'withdrawal' | null>(null)

  const load = React.useCallback(async () => {
    try { setRows(await api.listSavings()); setError(null) } catch (e) { setError(errorMessage(e)); setRows([]) }
  }, [])
  React.useEffect(() => { void load() }, [load])
  React.useEffect(() => setPage(1), [from, to, type])

  const all = rows ?? []
  const contributions = all.filter((r) => r.transaction_type === 'contribution').reduce((t, r) => t + r.amountCents, 0)
  const withdrawals = all.filter((r) => r.transaction_type === 'withdrawal').reduce((t, r) => t + r.amountCents, 0)
  const balance = contributions - withdrawals

  const filtered = all.filter((r) => (!from || r.transaction_date >= from) && (!to || r.transaction_date <= to) && (type === 'all' || r.transaction_type === type))
  const net = filtered.reduce((t, r) => t + (r.transaction_type === 'contribution' ? r.amountCents : -r.amountCents), 0)
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize)

  async function onDelete(r: SavingsRow) {
    const ok = await confirm({
      title: `Delete this ${r.transaction_type}?`,
      description: `${formatDate(r.transaction_date, dateFormat)} · ${formatUSD(r.amountCents)}. This can’t be undone.`,
      confirmText: 'Delete', destructive: true,
    })
    if (!ok) return
    try { await api.deleteSavings(r.id); toast.success('Savings record deleted'); void load() } catch (e) { toast.error(errorMessage(e)) }
  }

  return (
    <>
      <PageHeader
        title="Savings"
        description="Money moved into or out of savings. These are transfers, not income or expenses."
        actions={<>
          <Button variant="outline" onClick={() => setEditing('withdrawal')}><ArrowUpFromLine /> Withdraw</Button>
          <Button onClick={() => setEditing('contribution')}><Plus /> Add to savings</Button>
        </>}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <StatCard label="Current savings balance" value={formatUSD(balance)} hint="Contributions − withdrawals" icon={PiggyBank} tone="green" />
        <StatCard label="Total contributions" value={formatUSD(contributions)} icon={ArrowDownToLine} tone="blue" />
        <StatCard label="Total withdrawals" value={formatUSD(withdrawals)} icon={ArrowUpFromLine} />
      </div>

      <Card>
        <div className="flex flex-col gap-2 border-b p-4 sm:flex-row sm:items-end">
          <Field label="From" htmlFor="sv-from"><Input id="sv-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To" htmlFor="sv-to"><Input id="sv-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field label="Type" htmlFor="sv-type">
            <Select id="sv-type" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
              <option value="all">All</option><option value="contribution">Contributions</option><option value="withdrawal">Withdrawals</option>
            </Select>
          </Field>
          {(from || to || type !== 'all') && <Button variant="ghost" onClick={() => { setFrom(''); setTo(''); setType('all') }}>Clear</Button>}
        </div>
        {error ? <div className="p-4"><Alert variant="error">{error}</Alert></div>
          : rows === null ? <LoadingRows />
          : filtered.length === 0 ? (
            <EmptyState icon={PiggyBank} title="No savings records" description="Record money you set aside. It reduces your available balance but is not an expense." action={<Button onClick={() => setEditing('contribution')}><Plus /> Add to savings</Button>} />
          ) : (
            <>
              <Table>
                <THead><TR><TH className="w-14">No.</TH><TH>Date</TH><TH>Type</TH><TH className="text-right">Amount ($)</TH><TH>Remark</TH><TH className="w-24 text-right">Actions</TH></TR></THead>
                <TBody>
                  {pageRows.map((r, i) => (
                    <TR key={r.id}>
                      <TD className="text-muted-foreground">{(page - 1) * pageSize + i + 1}</TD>
                      <TD>{formatDate(r.transaction_date, dateFormat)}</TD>
                      <TD>{r.transaction_type === 'contribution' ? <Badge variant="blue">Contribution</Badge> : <Badge variant="amber">Withdrawal</Badge>}</TD>
                      <TD className="tabular text-right font-medium">{r.transaction_type === 'withdrawal' ? '−' : ''}{formatAmount(r.amountCents)}</TD>
                      <TD className="max-w-[320px] truncate text-muted-foreground" title={r.remark ?? ''}>{r.remark}</TD>
                      <TD className="text-right">
                        <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => setEditing(r)}><Pencil /></Button>
                        <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => void onDelete(r)}><Trash2 className="text-red-600" /></Button>
                      </TD>
                    </TR>
                  ))}
                </TBody>
                <TFoot><TR><TD colSpan={3}>Net change ({filtered.length})</TD><TD className="tabular text-right">{net < 0 ? '−' : ''}{formatAmount(Math.abs(net))}</TD><TD colSpan={2} /></TR></TFoot>
              </Table>
              <Pagination page={page} pageSize={pageSize} total={filtered.length} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1) }} />
            </>
          )}
      </Card>

      {editing && (
        <SavingsDialog
          key={typeof editing === 'string' ? editing : editing.id}
          record={typeof editing === 'string' ? null : editing}
          defaultType={typeof editing === 'string' ? editing : editing.transaction_type}
          allRows={all}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); void load() }}
        />
      )}
    </>
  )
}

export function SavingsDialog({ record, defaultType, allRows, onClose, onSaved }: {
  record: SavingsRow | null; defaultType: SavingsType; allRows: SavingsRow[]; onClose: () => void; onSaved: () => void
}) {
  const { profile, dateFormat } = useAuth()
  const [date, setDate] = React.useState(record?.transaction_date ?? todayISO())
  const [type, setType] = React.useState<SavingsType>(defaultType)
  const [amount, setAmount] = React.useState(record ? (record.amountCents / 100).toFixed(2) : '')
  const [remark, setRemark] = React.useState(record?.remark ?? '')
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!isValidISO(date)) { setError('Choose a valid date.'); return }
    const m = parseMoneyInput(amount)
    if (!m.ok) { setError(m.error); return }
    if (!profile?.allow_savings_overdraft) {
      const others = allRows.filter((r) => r.id !== record?.id)
      const check = lowestSavingsBalance([...others, { transaction_date: date, transaction_type: type, amountCents: m.cents }])
      if (check.minBalance < 0) {
        setError(`This would make your savings balance ${formatUSD(check.minBalance)} on ${formatDate(check.date, dateFormat)}. Withdrawals can’t exceed your savings balance (you can allow this in Settings).`)
        return
      }
    }
    setBusy(true)
    try {
      await api.saveSavings(record?.id ?? null, { transaction_date: date, transaction_type: type, amountCents: m.cents, remark: remark.trim() || null })
      toast.success(record ? 'Savings record updated' : type === 'contribution' ? 'Added to savings' : 'Withdrawal recorded')
      onSaved()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{record ? 'Edit savings record' : type === 'contribution' ? 'Add to savings' : 'Withdraw from savings'}</DialogTitle>
          <DialogDescription>Savings transfers move money between your available balance and savings (USD).</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4" noValidate>
          {error && <Alert variant="error">{error}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date" htmlFor="sd-date"><Input id="sd-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="Type" htmlFor="sd-type">
              <Select id="sd-type" value={type} onChange={(e) => setType(e.target.value as SavingsType)}>
                <option value="contribution">Contribution (into savings)</option>
                <option value="withdrawal">Withdrawal (out of savings)</option>
              </Select>
            </Field>
          </div>
          <Field label="Amount ($)" htmlFor="sd-amount"><MoneyInput id="sd-amount" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Remark (optional)" htmlFor="sd-remark"><Textarea id="sd-remark" maxLength={500} value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="e.g. Monthly savings" /></Field>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy && <Spinner />} Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
