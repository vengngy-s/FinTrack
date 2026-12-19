import * as React from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowLeft, ArrowRight, CheckCircle2, FileSpreadsheet, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input, Label, Select } from '@/components/ui/input'
import { Alert, Badge, Spinner } from '@/components/ui/misc'
import { TBody, TD, TH, THead, TR, Table } from '@/components/ui/table'
import { useConfirm } from '@/components/common'
import { useAuth } from '@/contexts/AuthContext'
import { useCategories } from '@/contexts/CategoriesContext'
import * as api from '@/lib/api'
import { formatDate } from '@/lib/dates'
import { formatAmount, formatUSD } from '@/lib/money'
import { detectDateOrder, excelSerialToISO, headerLooksNonUsd, type CellValue, type DateOrder } from '@/lib/excel/cells'
import { autoMap, mappingProblems, type Mapping, type Target } from '@/lib/excel/mapping'
import { ACCEPTED, readSpreadsheetFile, type SheetData } from '@/lib/excel/read'
import {
  buildRows, cellText, detectHeaderRow, keyToName, markDuplicates, selectRowsToImport, summarizeRows,
  type ImportOptions, type ImportRow,
} from '@/lib/excel/validate'
import { cn, errorMessage } from '@/lib/utils'

interface LoadedFile { id: string; name: string; size: number; sheets: SheetData[] | null; error: string | null; imported: string[] }

const STEPS = ['Upload', 'Preview', 'Map columns', 'Validate', 'Summary', 'Done']
const colLetter = (i: number) => { let s = ''; i++; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26) } return s }

export function ImportWizard({ onImported }: { onImported: () => void }) {
  const { expense: categories, refresh: refreshCategories } = useCategories()
  const { dateFormat } = useAuth()
  const confirm = useConfirm()
  const [step, setStep] = React.useState(0)
  const [files, setFiles] = React.useState<LoadedFile[]>([])
  const [fileId, setFileId] = React.useState<string | null>(null)
  const [sheetName, setSheetName] = React.useState<string | null>(null)
  const [headerRow, setHeaderRow] = React.useState(0)
  const [mapping, setMapping] = React.useState<Mapping>([])
  const [dateOrder, setDateOrder] = React.useState<DateOrder>('DMY')
  const [rows, setRows] = React.useState<ImportRow[]>([])
  const [opts, setOpts] = React.useState<ImportOptions>({ duplicates: 'skip', mismatches: 'exclude' })
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [result, setResult] = React.useState<{ count: number; cents: number } | null>(null)
  const [dragging, setDragging] = React.useState(false)
  const inputRef = React.useRef<HTMLInputElement>(null)

  const file = files.find((f) => f.id === fileId) ?? null
  const sheet = file?.sheets?.find((s) => s.name === sheetName) ?? null
  const grid: CellValue[][] = sheet?.rows ?? []
  const headers = grid[headerRow] ?? []
  const width = Math.max(headers.length, ...grid.slice(headerRow, headerRow + 30).map((r) => r?.length ?? 0))

  async function addFiles(list: FileList | File[]) {
    const arr = Array.from(list)
    for (const f of arr) {
      const id = `${f.name}-${f.size}-${f.lastModified}-${Math.random().toString(36).slice(2, 7)}`
      setFiles((cur) => [...cur, { id, name: f.name, size: f.size, sheets: null, error: null, imported: [] }])
      try {
        const sheets = await readSpreadsheetFile(f)
        const usable = sheets.filter((s) => s.rows.some((r) => r?.some((c) => c !== null && c !== '')))
        setFiles((cur) => cur.map((x) => (x.id === id ? { ...x, sheets: usable.length ? usable : sheets, error: usable.length ? null : 'This file has no data.' } : x)))
        setFileId((cur) => cur ?? id)
        setSheetName((cur) => cur ?? (usable[0]?.name ?? null))
      } catch (e) {
        setFiles((cur) => cur.map((x) => (x.id === id ? { ...x, error: (e as Error).message || 'Could not read this file.' } : x)))
      }
    }
  }

  function chooseFile(id: string) {
    const f = files.find((x) => x.id === id)
    setFileId(id)
    setSheetName(f?.sheets?.find((s) => !f.imported.includes(s.name))?.name ?? f?.sheets?.[0]?.name ?? null)
  }

  function goPreview() {
    if (!sheet) return
    setHeaderRow(detectHeaderRow(grid, categories))
    setStep(1)
  }

  function goMapping() {
    const m = autoMap(headers.slice(0, width).concat(Array(Math.max(0, width - headers.length)).fill(null)), categories)
    setMapping(m)
    const dateCol = m.findIndex((t) => t.type === 'date')
    if (dateCol >= 0) setDateOrder(detectDateOrder(grid.slice(headerRow + 1).map((r) => r?.[dateCol])).order)
    setStep(2)
  }

  const dateCol = mapping.findIndex((t) => t.type === 'date')
  const dateInfo = React.useMemo(() => (dateCol >= 0 ? detectDateOrder(grid.slice(headerRow + 1).map((r) => r?.[dateCol])) : null), [grid, headerRow, dateCol])
  const problems = mappingProblems(mapping)
  const usdWarnings = mapping.map((t, i) => (t.type === 'category' || t.type === 'new' || t.type === 'total') && headerLooksNonUsd(cellText(headers[i])) ? cellText(headers[i]) : null).filter(Boolean)

  async function runValidation() {
    setBusy(true); setError(null)
    try {
      const built = buildRows(grid, headerRow, mapping, dateOrder)
      const dates = built.filter((r) => r.status === 'valid' && r.date).map((r) => r.date!).sort()
      const existing = dates.length ? await api.listExpenseEntries({ from: dates[0], to: dates[dates.length - 1] }) : []
      setRows(markDuplicates(built, existing, categories))
      setStep(3)
    } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }

  const summary = summarizeRows(rows, opts)
  const newCategories = [...new Set(mapping.filter((t): t is Extract<Target, { type: 'new' }> => t.type === 'new').map((t) => t.name.trim()))]

  async function doImport() {
    const ready = selectRowsToImport(rows, opts)
    if (!ready.length || !file || !sheet) return
    const ok = await confirm({
      title: `Import ${ready.length} record${ready.length === 1 ? '' : 's'}?`,
      description: <>Total {formatUSD(summary.readyCents)} from <strong>{file.name}</strong> ({sheet.name}). {newCategories.length > 0 && <>New categories will be created: {newCategories.join(', ')}. </>}You can undo this import later from Import history.</>,
      confirmText: 'Import',
    })
    if (!ok) return
    setBusy(true); setError(null)
    try {
      // 1. Create any new categories (or reuse one that now exists with the same name).
      const idFor = new Map<string, string>()
      let latest = categories
      for (const name of newCategories) {
        const found = latest.find((c) => c.name.trim().toLowerCase() === name.toLowerCase())
        const id = found ? found.id : (await api.createCategory('expense', name)).id
        idFor.set(`new:${name.toLowerCase()}`, id)
        if (!found) latest = [...latest, { id, name, is_active: true, sort_order: 999 }]
      }
      const resolve = (k: string) => (k.startsWith('cat:') ? k.slice(4) : idFor.get(k)!)
      // 2. Save everything in one database transaction.
      await api.importExpenseBatch({
        filename: file.name,
        sheetName: sheet.name,
        totalRows: summary.totalRows,
        duplicateRows: summary.duplicateRows,
        duplicatesImported: summary.duplicatesImported,
        failedRows: summary.invalidRows + summary.excludedMismatch,
        entries: ready.map((r) => ({
          date: r.date!,
          remark: r.remark,
          items: Object.fromEntries(Object.entries(r.items).map(([k, c]) => [resolve(k), c])),
        })),
      })
      if (newCategories.length) await refreshCategories()
      setFiles((cur) => cur.map((f) => (f.id === file.id ? { ...f, imported: [...f.imported, sheet.name] } : f)))
      setResult({ count: ready.length, cents: summary.readyCents })
      setStep(5)
      toast.success(`Imported ${ready.length} records`)
      onImported()
    } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }

  function restart() {
    // Move straight on to the next worksheet (or file) that hasn't been imported yet.
    const order = [...files.filter((f) => f.id === fileId), ...files.filter((f) => f.id !== fileId)]
    for (const f of order) {
      const next = f.sheets?.find((s) => !f.imported.includes(s.name))
      if (next) { setFileId(f.id); setSheetName(next.name); break }
    }
    setStep(0); setRows([]); setMapping([]); setResult(null); setError(null)
    setOpts({ duplicates: 'skip', mismatches: 'exclude' })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Import expenses from Excel</CardTitle>
        <CardDescription>Supports .xlsx, .xls and .csv. Every amount is treated as USD. Nothing is saved until you confirm.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <ol className="flex flex-wrap gap-x-1 gap-y-2 text-xs sm:text-sm" aria-label="Import steps">
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-1">
              <span className={cn('flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold',
                i < step ? 'bg-primary text-white' : i === step ? 'bg-primary/15 text-primary ring-2 ring-primary' : 'bg-muted text-muted-foreground')}>{i < step ? '✓' : i + 1}</span>
              <span className={cn('mr-2', i === step ? 'font-semibold' : 'text-muted-foreground')}>{s}</span>
              {i < STEPS.length - 1 && <span className="mr-1 text-muted-foreground/40">›</span>}
            </li>
          ))}
        </ol>

        {error && <Alert variant="error">{error}</Alert>}

        {/* ---------------- Step 1: upload ---------------- */}
        {step === 0 && (
          <div className="space-y-4">
            <div
              onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); void addFiles(e.dataTransfer.files) }}
              className={cn('flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-10 text-center transition-colors',
                dragging ? 'border-primary bg-green-50' : 'border-input bg-muted/50')}
            >
              <Upload className="h-8 w-8 text-primary" />
              <p className="font-medium">Drag and drop Excel files here</p>
              <p className="text-sm text-muted-foreground">.xlsx, .xls or .csv · up to 10 MB each · several files at once</p>
              <Button variant="outline" onClick={() => inputRef.current?.click()}>Browse files</Button>
              <input ref={inputRef} type="file" accept={ACCEPTED} multiple hidden onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = '' }} />
            </div>

            {files.length > 0 && (
              <div className="space-y-2">
                <Label>Uploaded files</Label>
                <ul className="divide-y rounded-lg border">
                  {files.map((f) => (
                    <li key={f.id} className={cn('flex items-center gap-3 px-3 py-2.5', f.id === fileId && 'bg-green-50/70')}>
                      <input type="radio" name="file" aria-label={`Use ${f.name}`} disabled={!f.sheets} checked={f.id === fileId} onChange={() => chooseFile(f.id)} className="accent-green-700" />
                      <FileSpreadsheet className="h-5 w-5 shrink-0 text-primary" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{f.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {(f.size / 1024).toFixed(0)} KB
                          {f.sheets && ` · ${f.sheets.length} worksheet${f.sheets.length === 1 ? '' : 's'}`}
                          {f.imported.length > 0 && ` · imported: ${f.imported.join(', ')}`}
                        </p>
                        {f.error && <p className="text-xs text-destructive">{f.error}</p>}
                      </div>
                      {!f.sheets && !f.error && <Spinner />}
                      <Button variant="ghost" size="icon" aria-label={`Remove ${f.name}`} onClick={() => { setFiles((c) => c.filter((x) => x.id !== f.id)); if (fileId === f.id) { setFileId(null); setSheetName(null) } }}><X /></Button>
                    </li>
                  ))}
                </ul>
                {file?.sheets && (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <div className="space-y-1.5 sm:w-72">
                      <Label htmlFor="sheet">Worksheet</Label>
                      <Select id="sheet" value={sheetName ?? ''} onChange={(e) => setSheetName(e.target.value)}>
                        {file.sheets.map((s) => <option key={s.name} value={s.name}>{s.name}{file.imported.includes(s.name) ? ' (imported)' : ''}</option>)}
                      </Select>
                    </div>
                  </div>
                )}
              </div>
            )}
            <div className="flex justify-end"><Button disabled={!sheet} onClick={goPreview}>Next: preview <ArrowRight /></Button></div>
          </div>
        )}

        {/* ---------------- Step 2: preview ---------------- */}
        {step === 1 && sheet && (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <p className="text-sm text-muted-foreground"><strong className="text-foreground">{file?.name}</strong> · {sheet.name} · first 20 rows below the header</p>
              <div className="flex items-center gap-2">
                <Label htmlFor="hdr" className="whitespace-nowrap">Header is on row</Label>
                <Input id="hdr" type="number" min={1} max={Math.max(1, grid.length)} className="w-20" value={headerRow + 1}
                  onChange={(e) => setHeaderRow(Math.min(Math.max(0, Number(e.target.value) - 1), Math.max(0, grid.length - 1)))} />
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <span className="text-sm text-muted-foreground">Detected columns:</span>
              {headers.slice(0, width).map((h, i) => <Badge key={i} variant={cellText(h) ? 'green' : 'gray'}>{cellText(h) || `(column ${colLetter(i)})`}</Badge>)}
            </div>
            <Table wrapperClassName="rounded-lg border max-h-[420px]">
              <THead className="sticky top-0">
                <TR><TH className="w-12">Row</TH>{Array.from({ length: width }, (_, i) => <TH key={i}>{colLetter(i)}</TH>)}</TR>
              </THead>
              <TBody>
                {grid.slice(headerRow, headerRow + 21).map((r, ri) => (
                  <TR key={ri} className={ri === 0 ? 'bg-green-50 font-semibold' : undefined}>
                    <TD className="text-muted-foreground">{headerRow + ri + 1}</TD>
                    {Array.from({ length: width }, (_, ci) => <TD key={ci} className="max-w-[160px] truncate">{cellText(r?.[ci])}</TD>)}
                  </TR>
                ))}
              </TBody>
            </Table>
            <p className="text-xs text-muted-foreground">Excel dates may show as numbers (e.g. 46357) here. They are converted to real dates in the next steps.</p>
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(0)}><ArrowLeft /> Back</Button>
              <Button onClick={goMapping}>Next: map columns <ArrowRight /></Button>
            </div>
          </div>
        )}

        {/* ---------------- Step 3: mapping ---------------- */}
        {step === 2 && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">We matched your columns automatically. Check each one and change it if needed. The <strong>No.</strong> column is ignored (new numbers are generated) and <strong>Total</strong> is only used to check your sums.</p>
            <Table wrapperClassName="rounded-lg border">
              <THead><TR><TH>Column</TH><TH>Header in file</TH><TH>Sample values</TH><TH className="min-w-[230px]">Import as</TH></TR></THead>
              <TBody>
                {Array.from({ length: width }, (_, i) => {
                  const t = mapping[i] ?? { type: 'ignore' }
                  const samples = grid.slice(headerRow + 1).map((r) => r?.[i]).filter((v) => v !== null && v !== undefined && v !== '').slice(0, 3)
                  const value = t.type === 'category' ? `cat:${t.categoryId}` : t.type
                  return (
                    <TR key={i}>
                      <TD className="text-muted-foreground">{colLetter(i)}</TD>
                      <TD className="font-medium">{cellText(headers[i]) || <span className="text-muted-foreground">(empty)</span>}</TD>
                      <TD className="max-w-[220px] truncate text-muted-foreground">
                        {samples.map((v) => (typeof v === 'number' && t.type === 'date' ? formatDate(excelSerialToISO(v), dateFormat) : cellText(v))).join(' · ')}
                      </TD>
                      <TD>
                        <div className="flex flex-col gap-1.5">
                          <Select aria-label={`Import column ${colLetter(i)} as`} value={value}
                            onChange={(e) => {
                              const v = e.target.value
                              const next: Target = v.startsWith('cat:') ? { type: 'category', categoryId: v.slice(4) }
                                : v === 'new' ? { type: 'new', name: cellText(headers[i]) || `Column ${colLetter(i)}` }
                                : ({ type: v } as Target)
                              setMapping((m) => { const c = [...m]; while (c.length < width) c.push({ type: 'ignore' }); c[i] = next; return c })
                            }}
                            className={cn(t.type === 'ignore' && 'text-muted-foreground')}>
                            <option value="ignore">— Ignore this column —</option>
                            <option value="date">Date</option>
                            <option value="remark">Remark</option>
                            <option value="total">Total (check only)</option>
                            <option value="no">No. (ignored)</option>
                            <optgroup label="Expense category">
                              {categories.map((c) => <option key={c.id} value={`cat:${c.id}`}>{c.name}{c.is_active ? '' : ' (inactive)'}</option>)}
                            </optgroup>
                            <option value="new">＋ Create a new category…</option>
                          </Select>
                          {t.type === 'new' && (
                            <Input aria-label="New category name" maxLength={50} value={t.name}
                              onChange={(e) => setMapping((m) => { const c = [...m]; c[i] = { type: 'new', name: e.target.value }; return c })} />
                          )}
                        </div>
                      </TD>
                    </TR>
                  )
                })}
              </TBody>
            </Table>

            {dateInfo && dateInfo.textDates > 0 && (
              <div className="flex flex-col gap-2 rounded-lg border bg-muted p-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm">
                  {dateInfo.ambiguous
                    ? <>Dates like <strong>01/12/2026</strong> could be 1 December or 12 January. Choose how your file writes dates:</>
                    : <>Your dates are written <strong>{dateOrder === 'DMY' ? 'day first (DD/MM/YYYY)' : 'month first (MM/DD/YYYY)'}</strong>.</>}
                </p>
                <Select aria-label="Date order" className="sm:w-64" value={dateOrder} onChange={(e) => setDateOrder(e.target.value as DateOrder)}>
                  <option value="DMY">Day first: 01/12/2026 = 1 Dec 2026</option>
                  <option value="MDY">Month first: 01/12/2026 = 12 Jan 2026</option>
                </Select>
              </div>
            )}
            {usdWarnings.length > 0 && (
              <Alert variant="warning" title="Some headers mention another currency">
                {usdWarnings.join(', ')}. MyFinance stores USD only and never converts. Make sure these columns are in USD, or set them to Ignore.
              </Alert>
            )}
            {problems.length > 0 && <Alert variant="warning">{problems.map((p) => <p key={p}>{p}</p>)}</Alert>}
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(1)}><ArrowLeft /> Back</Button>
              <Button disabled={problems.length > 0 || busy} onClick={() => void runValidation()}>{busy && <Spinner />} Next: validate <ArrowRight /></Button>
            </div>
          </div>
        )}

        {/* ---------------- Step 4: validation ---------------- */}
        {step === 3 && (
          <ValidationStep rows={rows} opts={opts} setOpts={setOpts} categories={categories} dateFormat={dateFormat}
            onBack={() => setStep(2)} onNext={() => setStep(4)} summary={summary} />
        )}

        {/* ---------------- Step 5: summary ---------------- */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <SummaryTile label="Total rows detected" value={summary.totalRows} />
              <SummaryTile label="Valid rows" value={summary.validRows} tone="green" />
              <SummaryTile label="Invalid rows" value={summary.invalidRows} tone={summary.invalidRows ? 'red' : undefined} />
              <SummaryTile label="Duplicate rows" value={summary.duplicateRows} tone={summary.duplicateRows ? 'amber' : undefined} />
              <SummaryTile label="Total expense amount" value={formatUSD(summary.readyCents)} />
              <SummaryTile label="Records ready for import" value={summary.readyRows} tone="green" />
            </div>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Duplicates: {opts.duplicates === 'skip' ? `${summary.duplicateRows} will be skipped` : `${summary.duplicatesImported} will be imported anyway`}.</li>
              {summary.mismatchRows > 0 && <li>Rows whose Total didn’t match: {opts.mismatches === 'exclude' ? 'excluded' : 'imported using the category amounts (total recalculated)'}.</li>}
              {summary.emptyRows + summary.summaryRows > 0 && <li>{summary.emptyRows} row(s) with no amounts and {summary.summaryRows} total/summary row(s) are not imported.</li>}
              {newCategories.length > 0 && <li>New categories to create: <strong className="text-foreground">{newCategories.join(', ')}</strong>.</li>}
            </ul>
            <ReadyPreview rows={selectRowsToImport(rows, opts)} categories={categories} dateFormat={dateFormat} />
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(3)}><ArrowLeft /> Back</Button>
              <Button disabled={summary.readyRows === 0 || busy} onClick={() => void doImport()}>
                {busy && <Spinner />} Import {summary.readyRows} record{summary.readyRows === 1 ? '' : 's'}
              </Button>
            </div>
          </div>
        )}

        {/* ---------------- Step 6: done ---------------- */}
        {step === 5 && result && (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <CheckCircle2 className="h-12 w-12 text-primary" />
            <p className="text-lg font-semibold">Imported {result.count} records · {formatUSD(result.cents)}</p>
            <p className="max-w-md text-sm text-muted-foreground">They now appear in Money Out and Transactions, marked “Imported”. You can undo this from Import history below.</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild variant="outline"><Link to="/money-out">View in Money Out</Link></Button>
              <Button onClick={restart}>Import next sheet or file</Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function SummaryTile({ label, value, tone }: { label: string; value: React.ReactNode; tone?: 'green' | 'red' | 'amber' }) {
  return (
    <div className={cn('rounded-lg border p-3', tone === 'green' && 'border-green-200 bg-green-50', tone === 'red' && 'border-red-200 bg-red-50', tone === 'amber' && 'border-amber-200 bg-amber-50')}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="tabular mt-1 text-xl font-bold">{value}</p>
    </div>
  )
}

function ValidationStep({ rows, opts, setOpts, categories, dateFormat, onBack, onNext, summary }: {
  rows: ImportRow[]; opts: ImportOptions; setOpts: (o: ImportOptions) => void
  categories: ReturnType<typeof useCategories>['expense']; dateFormat: ReturnType<typeof useAuth>['dateFormat']
  onBack: () => void; onNext: () => void; summary: ReturnType<typeof summarizeRows>
}) {
  const invalid = rows.filter((r) => r.status === 'invalid')
  const dups = rows.filter((r) => r.status === 'valid' && r.duplicate)
  const mismatch = rows.filter((r) => r.status === 'valid' && r.totalMismatch)
  const otherWarnings = rows.filter((r) => r.status === 'valid' && r.warnings.some((w) => !w.startsWith('Total in file')))
  const ignored = rows.filter((r) => r.status === 'empty' || r.status === 'summary')
  const describe = (r: ImportRow) => Object.entries(r.items).map(([k, c]) => `${keyToName(k, categories)} ${formatAmount(c)}`).join(', ')

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <SummaryTile label="Rows checked" value={summary.totalRows} />
        <SummaryTile label="Valid" value={summary.validRows} tone="green" />
        <SummaryTile label="Invalid" value={summary.invalidRows} tone={summary.invalidRows ? 'red' : undefined} />
        <SummaryTile label="Duplicates" value={summary.duplicateRows} tone={summary.duplicateRows ? 'amber' : undefined} />
        <SummaryTile label="Total mismatches" value={summary.mismatchRows} tone={summary.mismatchRows ? 'amber' : undefined} />
      </div>

      {invalid.length === 0 && dups.length === 0 && mismatch.length === 0 && (
        <Alert variant="info" title="Everything looks good">All rows with amounts passed validation.</Alert>
      )}

      {invalid.length > 0 && (
        <Section title={`Invalid rows (${invalid.length}) — these will not be imported`} tone="red">
          <p className="text-sm text-muted-foreground">Fix them in Excel and import the file again, or add them by hand. Original values are never changed.</p>
          <Table wrapperClassName="rounded-lg border max-h-72">
            <THead className="sticky top-0"><TR><TH>Row</TH><TH>Problem</TH></TR></THead>
            <TBody>{invalid.map((r) => <TR key={r.rowNumber}><TD>{r.rowNumber}</TD><TD className="whitespace-normal text-red-700">{r.errors.join(' · ')}</TD></TR>)}</TBody>
          </Table>
        </Section>
      )}

      {dups.length > 0 && (
        <Section title={`Possible duplicates (${dups.length})`} tone="amber">
          <p className="text-sm text-muted-foreground">Same date, same category amounts and same remark as a record you already have, or as an earlier row in this file.</p>
          <Table wrapperClassName="rounded-lg border max-h-72">
            <THead className="sticky top-0"><TR><TH>Row</TH><TH>Date</TH><TH>Amounts</TH><TH className="text-right">Total</TH><TH>Remark</TH><TH>Matches</TH></TR></THead>
            <TBody>{dups.map((r) => (
              <TR key={r.rowNumber}>
                <TD>{r.rowNumber}</TD><TD>{formatDate(r.date, dateFormat)}</TD>
                <TD className="max-w-[260px] truncate" title={describe(r)}>{describe(r)}</TD>
                <TD className="tabular text-right">{formatAmount(r.sumCents)}</TD><TD>{r.remark}</TD>
                <TD>{r.duplicate === 'existing' ? <Badge variant="amber">Already saved</Badge> : <Badge>Repeated in file</Badge>}</TD>
              </TR>
            ))}</TBody>
          </Table>
          <Choice name="dups" value={opts.duplicates} onChange={(v) => setOpts({ ...opts, duplicates: v as ImportOptions['duplicates'] })}
            options={[{ value: 'skip', label: 'Skip duplicates', hint: 'Recommended when you re-import the same file.' }, { value: 'import', label: 'Import duplicates anyway', hint: 'Use when you really spent the same amounts twice.' }]} />
        </Section>
      )}

      {mismatch.length > 0 && (
        <Section title={`Total doesn’t match the categories (${mismatch.length})`} tone="amber">
          <Table wrapperClassName="rounded-lg border max-h-72">
            <THead className="sticky top-0"><TR><TH>Row</TH><TH>Date</TH><TH className="text-right">Total in file</TH><TH className="text-right">Sum of categories</TH><TH className="text-right">Difference</TH></TR></THead>
            <TBody>{mismatch.map((r) => (
              <TR key={r.rowNumber}>
                <TD>{r.rowNumber}</TD><TD>{formatDate(r.date, dateFormat)}</TD>
                <TD className="tabular text-right">{formatAmount(r.fileTotalCents ?? 0)}</TD>
                <TD className="tabular text-right">{formatAmount(r.sumCents)}</TD>
                <TD className="tabular text-right text-amber-700">{formatAmount(Math.abs((r.fileTotalCents ?? 0) - r.sumCents))}</TD>
              </TR>
            ))}</TBody>
          </Table>
          <Choice name="mismatch" value={opts.mismatches} onChange={(v) => setOpts({ ...opts, mismatches: v as ImportOptions['mismatches'] })}
            options={[{ value: 'exclude', label: 'Don’t import these rows', hint: 'Fix the file first.' }, { value: 'recalculate', label: 'Import them and recalculate the total', hint: 'The category amounts are kept exactly; the Total becomes their sum.' }]} />
        </Section>
      )}

      {otherWarnings.length > 0 && (
        <Section title={`Warnings (${otherWarnings.length}) — these rows will still be imported`} tone="gray">
          <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
            {otherWarnings.map((r) => <li key={r.rowNumber}><span className="text-muted-foreground">Row {r.rowNumber}:</span> {r.warnings.filter((w) => !w.startsWith('Total in file')).join(' · ')}</li>)}
          </ul>
        </Section>
      )}

      {ignored.length > 0 && (
        <p className="text-xs text-muted-foreground">Not imported: {ignored.filter((r) => r.status === 'empty').length} row(s) with no amounts, {ignored.filter((r) => r.status === 'summary').length} total/summary row(s) (rows {ignored.map((r) => r.rowNumber).slice(0, 12).join(', ')}{ignored.length > 12 ? '…' : ''}).</p>
      )}

      <div className="flex justify-between">
        <Button variant="outline" onClick={onBack}><ArrowLeft /> Back</Button>
        <Button onClick={onNext} disabled={summary.readyRows === 0}>Next: summary <ArrowRight /></Button>
      </div>
    </div>
  )
}

function Section({ title, tone, children }: { title: string; tone: 'red' | 'amber' | 'gray'; children: React.ReactNode }) {
  return (
    <div className={cn('space-y-3 rounded-lg border p-4', tone === 'red' && 'border-red-200', tone === 'amber' && 'border-amber-200')}>
      <p className={cn('font-medium', tone === 'red' && 'text-red-700', tone === 'amber' && 'text-amber-800')}>{title}</p>
      {children}
    </div>
  )
}

function Choice({ name, value, onChange, options }: { name: string; value: string; onChange: (v: string) => void; options: { value: string; label: string; hint: string }[] }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
      {options.map((o) => (
        <label key={o.value} className={cn('flex cursor-pointer gap-3 rounded-lg border p-3 text-sm', value === o.value && 'border-primary bg-green-50')}>
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="mt-0.5 accent-green-700" />
          <span><span className="font-medium">{o.label}</span><br /><span className="text-muted-foreground">{o.hint}</span></span>
        </label>
      ))}
    </div>
  )
}

function ReadyPreview({ rows, categories, dateFormat }: { rows: ImportRow[]; categories: ReturnType<typeof useCategories>['expense']; dateFormat: ReturnType<typeof useAuth>['dateFormat'] }) {
  if (!rows.length) return null
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r.items)))]
  const order = (k: string) => { const i = categories.findIndex((c) => `cat:${c.id}` === k); return i < 0 ? 999 : i }
  keys.sort((a, b) => order(a) - order(b))
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Records to import{rows.length > 50 ? ' (first 50)' : ''}</p>
      <Table wrapperClassName="rounded-lg border max-h-80">
        <THead className="sticky top-0"><TR><TH>Date</TH>{keys.map((k) => <TH key={k} className="text-right">{keyToName(k, categories)}</TH>)}<TH className="text-right">Total</TH><TH>Remark</TH></TR></THead>
        <TBody>
          {rows.slice(0, 50).map((r) => (
            <TR key={r.rowNumber}>
              <TD>{formatDate(r.date, dateFormat)}</TD>
              {keys.map((k) => <TD key={k} className={cn('tabular text-right', !r.items[k] && 'text-muted-foreground/40')}>{formatAmount(r.items[k] ?? 0)}</TD>)}
              <TD className="tabular text-right font-semibold">{formatAmount(r.sumCents)}</TD>
              <TD className="max-w-[200px] truncate text-muted-foreground">{r.remark}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  )
}
