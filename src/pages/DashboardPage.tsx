import * as React from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownCircle, ArrowUpCircle, BarChart3, FileSpreadsheet, Percent, PiggyBank, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Alert, Badge } from '@/components/ui/misc'
import { TBody, TD, TR, Table } from '@/components/ui/table'
import { LoadingRows, PageHeader, StatCard } from '@/components/common'
import { useAuth } from '@/contexts/AuthContext'
import * as api from '@/lib/api'
import { formatDate } from '@/lib/dates'
import { formatPercent, summarize, type FinanceSummary } from '@/lib/finance'
import { formatAmount, formatUSD, toCents } from '@/lib/money'
import type { UnifiedTx } from '@/lib/types'
import { errorMessage } from '@/lib/utils'

const KIND_LABEL: Record<UnifiedTx['kind'], { label: string; badge: 'green' | 'red' | 'blue' | 'amber' }> = {
  income: { label: 'Income', badge: 'green' },
  expense: { label: 'Expense', badge: 'red' },
  savings_contribution: { label: 'To savings', badge: 'blue' },
  savings_withdrawal: { label: 'From savings', badge: 'amber' },
}

export default function DashboardPage() {
  const { profile, dateFormat } = useAuth()
  const [summary, setSummary] = React.useState<FinanceSummary | null>(null)
  const [recent, setRecent] = React.useState<UnifiedTx[]>([])
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    let active = true
    Promise.all([
      api.getTotals(),
      api.listTransactions({ range: { from: null, to: null }, kinds: [], categoryId: null, search: '', sort: 'date_desc', page: 1, pageSize: 8 }),
    ]).then(([t, r]) => {
      if (!active) return
      setSummary(summarize({ ...t, openingBalanceCents: toCents(profile?.opening_balance ?? 0) }))
      setRecent(r.rows)
    }).catch((e) => active && setError(errorMessage(e)))
    return () => { active = false }
  }, [profile?.opening_balance])

  const firstName = profile?.full_name?.split(' ')[0]

  return (
    <>
      <PageHeader title={firstName ? `Hello, ${firstName}` : 'Dashboard'} description="Your all-time financial position, in USD." />
      {error && <Alert variant="error" className="mb-4">{error}</Alert>}
      {!summary && !error ? <LoadingRows /> : summary && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard label="Total Income" value={formatUSD(summary.totalIncome)} icon={ArrowDownCircle} tone="green" />
            <StatCard label="Total Expenses" value={formatUSD(summary.totalExpenses)} icon={ArrowUpCircle} tone="red" />
            <StatCard label="Savings Balance" value={formatUSD(summary.savingsBalance)} icon={PiggyBank} tone="blue" />
            <StatCard label="Available Balance" value={formatUSD(summary.availableBalance)} icon={Wallet}
              hint={profile?.opening_balance ? `Includes opening balance of ${formatUSD(toCents(profile.opening_balance))}` : 'Income − expenses − net savings transfers'} />
            <StatCard label="Savings Rate" value={formatPercent(summary.savingsRate)} icon={Percent} hint="Savings contributions ÷ income" />
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader className="flex-row items-center justify-between"><CardTitle>Recent transactions</CardTitle><Button asChild variant="link" size="sm"><Link to="/transactions">View all</Link></Button></CardHeader>
              <CardContent className="px-0 pb-2">
                {recent.length === 0 ? (
                  <p className="px-5 pb-4 text-sm text-muted-foreground">No transactions yet. Add your first income or expense, or import your Excel file.</p>
                ) : (
                  <Table>
                    <TBody>
                      {recent.map((t) => (
                        <TR key={t.kind + t.id}>
                          <TD className="pl-5 text-muted-foreground">{formatDate(t.transaction_date, dateFormat)}</TD>
                          <TD><Badge variant={KIND_LABEL[t.kind].badge}>{KIND_LABEL[t.kind].label}</Badge></TD>
                          <TD>{t.category}</TD>
                          <TD className="tabular pr-5 text-right font-medium">{formatAmount(t.amountCents)}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Quick actions</CardTitle></CardHeader>
              <CardContent className="grid gap-2">
                <Button asChild variant="outline" className="justify-start"><Link to="/money-out"><ArrowUpCircle /> Record an expense</Link></Button>
                <Button asChild variant="outline" className="justify-start"><Link to="/money-in"><ArrowDownCircle /> Record income</Link></Button>
                <Button asChild variant="outline" className="justify-start"><Link to="/savings"><PiggyBank /> Move money to savings</Link></Button>
                <Button asChild variant="outline" className="justify-start"><Link to="/import-export"><FileSpreadsheet /> Import Excel records</Link></Button>
                <div className="mt-2 flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-xs text-muted-foreground">
                  <BarChart3 className="mt-0.5 h-4 w-4 shrink-0" />
                  Charts, period filters and budget tracking arrive in Part 2.
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </>
  )
}
