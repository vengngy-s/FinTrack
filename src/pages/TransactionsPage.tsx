import * as React from 'react'
import { toast } from 'sonner'
import { ArrowLeftRight, Pencil, Search, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field, Input, Select } from '@/components/ui/input'
import { Alert, Badge } from '@/components/ui/misc'
import { TBody, TD, TH, THead, TR, Table } from '@/components/ui/table'
import { EmptyState, LoadingRows, PageHeader, Pagination, useConfirm } from '@/components/common'
import { useAuth } from '@/contexts/AuthContext'
import { useCategories } from '@/contexts/CategoriesContext'
import * as api from '@/lib/api'
import { formatDate } from '@/lib/dates'
import { formatAmount, formatUSD } from '@/lib/money'
import type { ExpenseEntry, IncomeTx, SavingsRow, TxKind, UnifiedTx } from '@/lib/types'
import { cn, errorMessage } from '@/lib/utils'
import { IncomeDialog } from './MoneyInPage'
import { ExpenseDialog } from './MoneyOutPage'
import { SavingsDialog } from './SavingsPage'

const KINDS: { value: TxKind; label: string; badge: 'green' | 'red' | 'blue' | 'amber'; sign: string }[] = [
  { value: 'income', label: 'Income', badge: 'green', sign: '+' },
  { value: 'expense', label: 'Expense', badge: 'red', sign: '−' },
  { value: 'savings_contribution', label: 'Transfer to savings', badge: 'blue', sign: '' },
  { value: 'savings_withdrawal', label: 'Transfer from savings', badge: 'amber', sign: '' },
]
const kindInfo = (k: TxKind) => KINDS.find((x) => x.value === k)!

type Editing =
  | { kind: 'income'; record: IncomeTx }
  | { kind: 'expense'; entry: ExpenseEntry }
  | { kind: 'savings'; record: SavingsRow; all: SavingsRow[] }

export default function TransactionsPage() {
  const { dateFormat } = useAuth()
  const { expense, income } = useCategories()
  const confirm = useConfirm()
  const [kinds, setKinds] = React.useState<TxKind[]>(KINDS.map((k) => k.value))
  const [categoryId, setCategoryId] = React.useState('')
  const [from, setFrom] = React.useState('')
  const [to, setTo] = React.useState('')
  const [search, setSearch] = React.useState('')
  const [debounced, setDebounced] = React.useState('')
  const [sort, setSort] = React.useState<api.TxQuery['sort']>('date_desc')
  const [page, setPage] = React.useState(1)
  const [pageSize, setPageSize] = React.useState(20)
  const [data, setData] = React.useState<{ rows: UnifiedTx[]; total: number } | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [editing, setEditing] = React.useState<Editing | null>(null)

  React.useEffect(() => { const t = setTimeout(() => setDebounced(search), 300); return () => clearTimeout(t) }, [search])
  React.useEffect(() => setPage(1), [kinds, categoryId, from, to, debounced, sort, pageSize])

  const load = React.useCallback(async () => {
    if (kinds.length === 0) { setData({ rows: [], total: 0 }); return }
    try {
      setData(await api.listTransactions({ range: { from: from || null, to: to || null }, kinds, categoryId: categoryId || null, search: debounced, sort, page, pageSize }))
      setError(null)
    } catch (e) { setError(errorMessage(e)); setData({ rows: [], total: 0 }) }
  }, [kinds, categoryId, from, to, debounced, sort, page, pageSize])
  React.useEffect(() => { void load() }, [load])

  const toggleKind = (k: TxKind) => setKinds((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]))

  async function onEdit(t: UnifiedTx) {
    try {
      if (t.kind === 'income') {
        const r = await api.getIncome(t.id)
        if (r) setEditing({ kind: 'income', record: r })
      } else if (t.kind === 'expense' && t.entry_id) {
        const e = await api.getExpenseEntry(t.entry_id)
        if (e) setEditing({ kind: 'expense', entry: e })
      } else {
        const all = await api.listSavings()
        const r = all.find((x) => x.id === t.id)
        if (r) setEditing({ kind: 'savings', record: r, all })
      }
    } catch (e) { toast.error(errorMessage(e)) }
  }

  async function onDelete(t: UnifiedTx) {
    const what = t.kind === 'expense'
      ? `the ${t.category} amount (${formatUSD(t.amountCents)}) from the expense record of ${formatDate(t.transaction_date, dateFormat)}. Other categories in that record are kept.`
      : `${kindInfo(t.kind).label.toLowerCase()} of ${formatUSD(t.amountCents)} on ${formatDate(t.transaction_date, dateFormat)}.`
    const ok = await confirm({ title: 'Delete this transaction?', description: `This deletes ${what} It can’t be undone.`, confirmText: 'Delete', destructive: true })
    if (!ok) return
    try {
      if (t.kind === 'income') await api.deleteIncome(t.id)
      else if (t.kind === 'expense') await api.deleteExpenseItem(t.id)
      else await api.deleteSavings(t.id)
      toast.success('Transaction deleted')
      void load()
    } catch (e) { toast.error(errorMessage(e)) }
  }

  const done = () => { setEditing(null); void load() }

  return (
    <>
      <PageHeader title="Transactions" description="Income, expenses and savings transfers in one place. Savings transfers are never counted as income or expenses." />
      <Card>
        <div className="space-y-3 border-b p-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Transaction type">
            {KINDS.map((k) => (
              <button key={k.value} type="button" aria-pressed={kinds.includes(k.value)} onClick={() => toggleKind(k.value)}
                className={cn('rounded-full border px-3 py-1 text-sm font-medium transition-colors',
                  kinds.includes(k.value) ? 'border-primary bg-secondary text-secondary-foreground' : 'border-input bg-white text-muted-foreground hover:bg-slate-50')}>
                {k.label}
              </button>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Search remark" htmlFor="tx-search">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input id="tx-search" className="pl-8" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="e.g. salary" />
              </div>
            </Field>
            <Field label="Category" htmlFor="tx-cat">
              <Select id="tx-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">All categories</option>
                <optgroup label="Expense">{expense.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
                <optgroup label="Income">{income.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
              </Select>
            </Field>
            <Field label="From" htmlFor="tx-from"><Input id="tx-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
            <Field label="To" htmlFor="tx-to"><Input id="tx-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
            <Field label="Sort" htmlFor="tx-sort">
              <Select id="tx-sort" value={sort} onChange={(e) => setSort(e.target.value as api.TxQuery['sort'])}>
                <option value="date_desc">Date: newest first</option>
                <option value="date_asc">Date: oldest first</option>
                <option value="amount_desc">Amount: highest first</option>
                <option value="amount_asc">Amount: lowest first</option>
              </Select>
            </Field>
          </div>
        </div>

        {error ? <div className="p-4"><Alert variant="error">{error}</Alert></div>
          : data === null ? <LoadingRows />
          : data.rows.length === 0 ? <EmptyState icon={ArrowLeftRight} title="No transactions found" description="Try a different filter, or add income, expenses and savings first." />
          : (
            <>
              <Table>
                <THead><TR><TH>Date</TH><TH>Transaction Type</TH><TH>Category</TH><TH className="text-right">Amount ($)</TH><TH>Remark</TH><TH className="w-24 text-right">Actions</TH></TR></THead>
                <TBody>
                  {data.rows.map((t) => {
                    const k = kindInfo(t.kind)
                    return (
                      <TR key={t.kind + t.id}>
                        <TD>{formatDate(t.transaction_date, dateFormat)}</TD>
                        <TD><Badge variant={k.badge}>{k.label}</Badge></TD>
                        <TD>{t.category}</TD>
                        <TD className={cn('tabular text-right font-medium', t.kind === 'income' && 'text-green-700', t.kind === 'expense' && 'text-red-700')}>{k.sign}{formatAmount(t.amountCents)}</TD>
                        <TD className="max-w-[300px] truncate text-muted-foreground" title={t.remark ?? ''}>{t.remark}</TD>
                        <TD className="text-right">
                          <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => void onEdit(t)}><Pencil /></Button>
                          <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => void onDelete(t)}><Trash2 className="text-red-600" /></Button>
                        </TD>
                      </TR>
                    )
                  })}
                </TBody>
              </Table>
              <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} onPageSize={setPageSize} />
            </>
          )}
      </Card>

      {editing?.kind === 'income' && <IncomeDialog open record={editing.record} onClose={() => setEditing(null)} onSaved={done} />}
      {editing?.kind === 'expense' && <ExpenseDialog entry={editing.entry} onClose={() => setEditing(null)} onSaved={done} />}
      {editing?.kind === 'savings' && <SavingsDialog record={editing.record} defaultType={editing.record.transaction_type} allRows={editing.all} onClose={() => setEditing(null)} onSaved={done} />}
    </>
  )
}
