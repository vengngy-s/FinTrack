import * as React from 'react'
import { toast } from 'sonner'
import { Download, History, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Alert } from '@/components/ui/misc'
import { TBody, TD, TH, THead, TR, Table } from '@/components/ui/table'
import { EmptyState, LoadingRows, PageHeader, useConfirm } from '@/components/common'
import { ImportWizard } from '@/features/ImportWizard'
import { useAuth } from '@/contexts/AuthContext'
import * as api from '@/lib/api'
import { formatDate } from '@/lib/dates'
import { formatUSD } from '@/lib/money'
import type { ImportHistoryRow } from '@/lib/types'
import { errorMessage } from '@/lib/utils'

export default function ImportExportPage() {
  const { dateFormat } = useAuth()
  const confirm = useConfirm()
  const [history, setHistory] = React.useState<ImportHistoryRow[] | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    try { setHistory(await api.listImportHistory()); setError(null) } catch (e) { setError(errorMessage(e)); setHistory([]) }
  }, [])
  React.useEffect(() => { void load() }, [load])

  async function undo(h: ImportHistoryRow) {
    const ok = await confirm({
      title: 'Undo this import?',
      description: <>This deletes the {h.successful_rows} expense record(s) imported from <strong>{h.filename}</strong>{h.sheet_name ? ` (${h.sheet_name})` : ''}, including any edits you made to them since. Records you added by hand are not touched.</>,
      confirmText: 'Undo import', destructive: true,
    })
    if (!ok) return
    try {
      const n = await api.undoImport(h.id)
      toast.success(`Removed ${n} imported record(s)`)
      void load()
    } catch (e) { toast.error(errorMessage(e)) }
  }

  return (
    <>
      <PageHeader title="Excel Import / Export" description="Bring in your existing Excel expense records, and download reports." />
      <div className="space-y-4">
        <ImportWizard onImported={load} />

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><History className="h-4 w-4" /> Import history</CardTitle>
            <CardDescription>Every import is saved as one batch, so you can undo it in one click.</CardDescription>
          </CardHeader>
          <CardContent className="px-0 pb-2">
            {error ? <div className="px-5"><Alert variant="error">{error}</Alert></div>
              : history === null ? <LoadingRows />
              : history.length === 0 ? <EmptyState icon={History} title="No imports yet" />
              : (
                <Table>
                  <THead><TR><TH>Imported</TH><TH>File</TH><TH className="text-right">Rows in file</TH><TH className="text-right">Imported</TH><TH className="text-right">Duplicates</TH><TH className="text-right">Failed / excluded</TH><TH className="text-right">Amount</TH><TH /></TR></THead>
                  <TBody>
                    {history.map((h) => (
                      <TR key={h.id}>
                        <TD>{formatDate(h.imported_at.slice(0, 10), dateFormat)} {new Date(h.imported_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</TD>
                        <TD className="max-w-[240px] truncate" title={h.filename}>{h.filename}{h.sheet_name && <span className="text-muted-foreground"> · {h.sheet_name}</span>}</TD>
                        <TD className="tabular text-right">{h.total_rows}</TD>
                        <TD className="tabular text-right font-medium">{h.successful_rows}</TD>
                        <TD className="tabular text-right">{h.duplicate_rows}{h.duplicates_imported > 0 && <span className="text-muted-foreground"> ({h.duplicates_imported} imported)</span>}</TD>
                        <TD className="tabular text-right">{h.failed_rows}</TD>
                        <TD className="tabular text-right">{formatUSD(h.totalCents)}</TD>
                        <TD className="text-right"><Button variant="ghost" size="sm" onClick={() => void undo(h)}><Undo2 /> Undo</Button></TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Download className="h-4 w-4" /> Export to Excel</CardTitle>
            <CardDescription>Download expenses in your wide-column layout, plus income, savings, budgets and a Summary sheet.</CardDescription>
          </CardHeader>
          <CardContent><Alert variant="info">Excel export arrives in Part 2.</Alert></CardContent>
        </Card>
      </div>
    </>
  )
}
