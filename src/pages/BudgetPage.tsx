import * as React from 'react'
import { toast } from 'sonner'
import { ChevronLeft, ChevronRight, Copy, Eraser, Save, Star, Wand2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select } from '@/components/ui/input'
import { Alert, Spinner, Tabs } from '@/components/ui/misc'
import { TBody, TD, TFoot, TH, THead, TR, Table } from '@/components/ui/table'
import { LoadingRows, PageHeader, useConfirm } from '@/components/common'
import { StatusBadge, UtilizationBar } from '@/components/charts/Status'
import { MoneyInput } from '@/components/MoneyInput'
import { useCategories } from '@/contexts/CategoriesContext'
import { useFinanceData } from '@/hooks/useFinanceData'
import * as api from '@/lib/api'
import { budgetLines, type BudgetLine } from '@/lib/analytics'
import { budgetStatus, formatUtilization, utilization, type BudgetStatus } from '@/lib/budget'
import { MONTH_NAMES, addMonths, parseISO, todayISO, yearOptions } from '@/lib/dates'
import { formatUSD, parseMoneyInput } from '@/lib/money'
import { cn, errorMessage } from '@/lib/utils'

const OVERALL = '__overall__'
const toInput = (c: number | null | undefined) => (c === null || c === undefined ? '' : (c / 100).toFixed(2))

export default function BudgetPage() {
  const [tab, setTab] = React.useState<'month' | 'defaults'>(() => (window.location.hash.includes('tab=defaults') ? 'defaults' : 'month'))
  return (
    <>
      <PageHeader title="Budget Management" description="Set monthly limits overall and per category (USD). Budgets never stop you from recording expenses." />
      <Tabs className="mb-4" value={tab} onChange={setTab} options={[{ value: 'month', label: 'Monthly budget' }, { value: 'defaults', label: 'Default budgets' }]} />
      {tab === 'month' ? <MonthBudget /> : <DefaultBudgets />}
    </>
  )
}

function MonthBudget() {
  const { expense: categories } = useCategories()
  const { data, budgets, error, reload } = useFinanceData()
  const confirm = useConfirm()
  const t = parseISO(todayISO())
  const [ym, setYm] = React.useState({ y: t.y, m: t.m })
  const [inputs, setInputs] = React.useState<Record<string, string>>({})
  const [busy, setBusy] = React.useState(false)

  const monthBudgets = budgets.filter((b) => b.year === ym.y && b.month === ym.m)
  const saved = React.useMemo(() => {
    const o: Record<string, string> = { [OVERALL]: toInput(monthBudgets.find((b) => b.categoryId === null)?.cents) }
    for (const b of monthBudgets) if (b.categoryId) o[b.categoryId] = toInput(b.cents)
    return o
  }, [budgets, ym.y, ym.m]) // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => setInputs(saved), [saved])

  const lines = data ? budgetLines(data.expenses, budgets, ym.y, ym.m, categories.filter((c) => c.is_active).map((c) => c.id)) : null
  const shownCats = categories.filter((c) => c.is_active || monthBudgets.some((b) => b.categoryId === c.id) || (lines?.categories.find((l) => l.categoryId === c.id)?.spent ?? 0) > 0)

  const parsed = Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, parseMoneyInput(v, { allowEmpty: true, allowZero: true })]))
  const changed = Object.keys({ ...inputs, ...saved }).some((k) => (inputs[k] ?? '') !== (saved[k] ?? ''))
  const invalid = Object.values(parsed).some((p) => !p.ok)

  // Live preview of utilization using what is typed, before saving.
  const preview = (key: string, spent: number): BudgetLine => {
    const p = parsed[key]
    const budget = !inputs[key]?.trim() || !p?.ok ? null : p.cents
    const pct = utilization(spent, budget)
    return { categoryId: key === OVERALL ? null : key, budget, spent, remaining: budget === null ? null : budget - spent, pct, status: budgetStatus(pct) }
  }
  const spentOf = (id: string) => lines?.categories.find((l) => l.categoryId === id)?.spent ?? 0
  const catLines = shownCats.map((c) => preview(c.id, spentOf(c.id)))
  const overallLine = preview(OVERALL, lines?.overall.spent ?? 0)
  const catBudgetSum = catLines.reduce((s, l) => s + (l.budget ?? 0), 0)
  const counts = [overallLine, ...catLines].reduce<Record<BudgetStatus, number>>((acc, l) => ({ ...acc, [l.status]: acc[l.status] + 1 }), { none: 0, normal: 0, approaching: 0, almost: 0, exceeded: 0 })
  const monthName = `${MONTH_NAMES[ym.m - 1]} ${ym.y}`

  async function save() {
    if (invalid) { toast.error('Fix the highlighted amounts first.'); return }
    setBusy(true)
    try {
      const wanted = [OVERALL, ...shownCats.map((c) => c.id), ...monthBudgets.filter((b) => b.categoryId && !shownCats.some((c) => c.id === b.categoryId)).map((b) => b.categoryId!)]
        .map((k) => ({ categoryId: k === OVERALL ? null : k, cents: inputs[k]?.trim() && parsed[k]?.ok ? (parsed[k] as { cents: number }).cents : null }))
      await api.saveMonthBudgets(ym.y, ym.m, wanted)
      toast.success(`Budget for ${monthName} saved`)
      await reload()
    } catch (e) { toast.error(errorMessage(e)) } finally { setBusy(false) }
  }

  async function fill(from: 'previous' | 'defaults') {
    let src: { categoryId: string | null; cents: number }[] = []
    if (from === 'previous') {
      const p = addMonths(ym.y, ym.m, -1)
      src = budgets.filter((b) => b.year === p.y && b.month === p.m)
      if (!src.length) { toast.info(`No budget saved for ${MONTH_NAMES[p.m - 1]} ${p.y}.`); return }
    } else {
      src = await api.listDefaultBudgets().catch(() => [])
      if (!src.length) { toast.info('You have no default budgets yet. Set them in the Default budgets tab.'); return }
    }
    const next: Record<string, string> = { [OVERALL]: '' }
    for (const c of shownCats) next[c.id] = ''
    for (const b of src) next[b.categoryId ?? OVERALL] = toInput(b.cents)
    setInputs(next)
    toast.info('Filled in. Check the amounts, then click Save budget.')
  }

  async function clearMonth() {
    if (!monthBudgets.length) { setInputs(Object.fromEntries(Object.keys(inputs).map((k) => [k, '']))); return }
    const ok = await confirm({ title: `Delete the budget for ${monthName}?`, description: 'All budget amounts for this month are removed. Your expenses are not touched.', confirmText: 'Delete budget', destructive: true })
    if (!ok) return
    setBusy(true)
    try {
      await api.saveMonthBudgets(ym.y, ym.m, monthBudgets.map((b) => ({ categoryId: b.categoryId, cents: null })))
      toast.success('Budget deleted'); await reload()
    } catch (e) { toast.error(errorMessage(e)) } finally { setBusy(false) }
  }

  async function saveAsDefault() {
    if (invalid) { toast.error('Fix the highlighted amounts first.'); return }
    const ok = await confirm({ title: 'Use these amounts as your default budgets?', description: 'New months can then be filled in with one click. Your existing defaults are replaced.', confirmText: 'Save as defaults' })
    if (!ok) return
    try {
      const existing = await api.listDefaultBudgets()
      const keys = new Set([OVERALL, ...shownCats.map((c) => c.id), ...existing.map((e) => e.categoryId ?? OVERALL)])
      await api.saveDefaultBudgets([...keys].map((k) => ({ categoryId: k === OVERALL ? null : k, cents: inputs[k]?.trim() && parsed[k]?.ok ? (parsed[k] as { cents: number }).cents : null })))
      toast.success('Default budgets saved')
    } catch (e) { toast.error(errorMessage(e)) }
  }

  const go = (d: number) => { if (changed && !window.confirm('You have unsaved changes. Leave this month anyway?')) return; setYm(addMonths(ym.y, ym.m, d)) }

  if (error) return <Alert variant="error">{error}</Alert>
  if (!lines) return <LoadingRows />

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => go(-1)}><ChevronLeft /></Button>
            <Select aria-label="Month" className="w-[140px]" value={ym.m} onChange={(e) => { if (!changed || window.confirm('Discard unsaved changes?')) setYm({ ...ym, m: Number(e.target.value) }) }}>
              {MONTH_NAMES.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
            </Select>
            <Select aria-label="Year" className="w-[100px]" value={ym.y} onChange={(e) => { if (!changed || window.confirm('Discard unsaved changes?')) setYm({ ...ym, y: Number(e.target.value) }) }}>
              {yearOptions([ym.y]).map((y) => <option key={y} value={y}>{y}</option>)}
            </Select>
            <Button variant="outline" size="icon" aria-label="Next month" onClick={() => go(1)}><ChevronRight /></Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => void fill('previous')}><Copy /> Copy last month</Button>
            <Button variant="outline" size="sm" onClick={() => void fill('defaults')}><Wand2 /> Use defaults</Button>
            <Button variant="outline" size="sm" onClick={() => void saveAsDefault()}><Star /> Save as defaults</Button>
            <Button variant="ghost" size="sm" onClick={() => void clearMonth()}><Eraser /> Clear</Button>
          </div>
        </CardContent>
      </Card>

      {(counts.exceeded > 0 || counts.almost > 0 || counts.approaching > 0) && (
        <Alert variant={counts.exceeded ? 'error' : 'warning'} title={`Budget alerts for ${monthName}`}>
          {[counts.exceeded && `${counts.exceeded} exceeded`, counts.almost && `${counts.almost} almost reached`, counts.approaching && `${counts.approaching} approaching`].filter(Boolean).join(' · ')}.
          {' '}You can still record expenses as usual.
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Overall monthly spending limit</CardTitle>
          <CardDescription>Optional. Without it, the sum of your category budgets ({formatUSD(catBudgetSum)}) is used on the dashboard.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-[220px_1fr] md:items-center">
          <MoneyInput aria-label="Overall limit" value={inputs[OVERALL] ?? ''} aria-invalid={parsed[OVERALL] ? !parsed[OVERALL].ok : false} onChange={(e) => setInputs({ ...inputs, [OVERALL]: e.target.value })} />
          <div className="space-y-1.5">
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <span className="tabular">Spent {formatUSD(overallLine.spent)}{overallLine.budget !== null && <> of {formatUSD(overallLine.budget)}</>}</span>
              <span className="tabular font-medium">{formatUtilization(overallLine.pct)}</span>
            </div>
            <UtilizationBar line={overallLine} />
            <div className="flex justify-between text-xs text-muted-foreground"><StatusBadge status={overallLine.status} />{overallLine.remaining !== null && <span className="tabular">{overallLine.remaining >= 0 ? `${formatUSD(overallLine.remaining)} left` : `${formatUSD(-overallLine.remaining)} over`}</span>}</div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Category budgets · {monthName}</CardTitle><CardDescription>Leave a box empty for no budget. Thresholds: below 70% normal · 70–89% approaching · 90–99% almost reached · 100%+ exceeded.</CardDescription></CardHeader>
        <CardContent className="px-0 pb-0">
          <Table>
            <THead><TR><TH className="pl-5">Category</TH><TH className="w-[150px]">Monthly budget</TH><TH className="text-right">Actual</TH><TH className="text-right">Remaining</TH><TH className="min-w-[200px]">Utilization</TH></TR></THead>
            <TBody>
              {shownCats.map((c, i) => {
                const l = catLines[i]
                return (
                  <TR key={c.id}>
                    <TD className="pl-5 font-medium">{c.name}{!c.is_active && <span className="ml-1 text-xs text-muted-foreground">(inactive)</span>}</TD>
                    <TD><MoneyInput aria-label={`${c.name} budget`} className="h-8" value={inputs[c.id] ?? ''} aria-invalid={parsed[c.id] ? !parsed[c.id].ok : false} onChange={(e) => setInputs({ ...inputs, [c.id]: e.target.value })} /></TD>
                    <TD className="tabular text-right">{formatUSD(l.spent)}</TD>
                    <TD className={cn('tabular text-right', l.remaining !== null && l.remaining < 0 && 'text-red-700')}>{l.remaining === null ? '—' : l.remaining < 0 ? `-${formatUSD(-l.remaining)}` : formatUSD(l.remaining)}</TD>
                    <TD>
                      <div className="flex items-center gap-2"><div className="flex-1"><UtilizationBar line={l} /></div><span className="tabular w-14 text-right text-xs">{formatUtilization(l.pct)}</span></div>
                      <StatusBadge status={l.status} className="mt-1 text-muted-foreground" />
                    </TD>
                  </TR>
                )
              })}
            </TBody>
            <TFoot>
              <TR>
                <TD className="pl-5">Total of categories</TD>
                <TD className="tabular">{formatUSD(catBudgetSum)}</TD>
                <TD className="tabular text-right">{formatUSD(catLines.reduce((s, l) => s + l.spent, 0))}</TD>
                <TD className="tabular text-right">{formatUSD(catBudgetSum - catLines.filter((l) => l.budget !== null).reduce((s, l) => s + l.spent, 0))}</TD>
                <TD />
              </TR>
            </TFoot>
          </Table>
        </CardContent>
      </Card>

      <div className="sticky bottom-3 z-10 flex justify-end">
        <Button size="lg" className="shadow-lg" disabled={!changed || busy || invalid} onClick={() => void save()}>{busy ? <Spinner /> : <Save />} Save budget</Button>
      </div>
    </div>
  )
}

function DefaultBudgets() {
  const { expense: categories } = useCategories()
  const [inputs, setInputs] = React.useState<Record<string, string> | null>(null)
  const [busy, setBusy] = React.useState(false)
  const load = React.useCallback(async () => {
    const d = await api.listDefaultBudgets()
    const o: Record<string, string> = { [OVERALL]: toInput(d.find((x) => x.categoryId === null)?.cents) }
    for (const x of d) if (x.categoryId) o[x.categoryId] = toInput(x.cents)
    setInputs(o)
  }, [])
  React.useEffect(() => { void load().catch((e) => toast.error(errorMessage(e))) }, [load])
  if (!inputs) return <LoadingRows />
  const parsed = Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, parseMoneyInput(v, { allowEmpty: true, allowZero: true })]))
  const invalid = Object.values(parsed).some((p) => !p.ok)
  const shown = categories.filter((c) => c.is_active || inputs[c.id])

  async function save() {
    setBusy(true)
    try {
      await api.saveDefaultBudgets([OVERALL, ...shown.map((c) => c.id)].map((k) => ({ categoryId: k === OVERALL ? null : k, cents: inputs![k]?.trim() && parsed[k]?.ok ? (parsed[k] as { cents: number }).cents : null })))
      toast.success('Default budgets saved'); await load()
    } catch (e) { toast.error(errorMessage(e)) } finally { setBusy(false) }
  }

  return (
    <Card>
      <CardHeader><CardTitle>Default budgets</CardTitle><CardDescription>Your usual monthly amounts. In any month, click “Use defaults” to fill them in, then adjust and save.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1 sm:col-span-2 lg:col-span-3">
            <span className="text-sm font-medium">Overall monthly limit (optional)</span>
            <MoneyInput className="max-w-[220px]" value={inputs[OVERALL] ?? ''} aria-invalid={parsed[OVERALL] ? !parsed[OVERALL].ok : false} onChange={(e) => setInputs({ ...inputs, [OVERALL]: e.target.value })} />
          </label>
          {shown.map((c) => (
            <label key={c.id} className="space-y-1">
              <span className="text-sm text-muted-foreground">{c.name}</span>
              <MoneyInput value={inputs[c.id] ?? ''} aria-invalid={parsed[c.id] ? !parsed[c.id].ok : false} onChange={(e) => setInputs({ ...inputs, [c.id]: e.target.value })} />
            </label>
          ))}
        </div>
        <Button disabled={busy || invalid} onClick={() => void save()}>{busy ? <Spinner /> : <Save />} Save defaults</Button>
      </CardContent>
    </Card>
  )
}
