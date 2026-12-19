// Every database call the app makes lives in this file.
// Row Level Security on the server guarantees each query only ever sees
// the signed-in user's own rows, so no user_id filter is needed for safety
// (user_id is filled in by the database default auth.uid()).
import { supabase } from './supabase'
import type { BudgetItem, FinanceData } from './analytics'
import { fromCents, toCents } from './money'
import type {
  Category, CategoryKind, DateRange, ExpenseEntry, ImportHistoryRow, IncomeTx,
  Profile, RecurringIncome, SavingsRow, SavingsType, TxKind, UnifiedTx,
} from './types'

const PAGE = 1000 // Supabase returns at most 1000 rows per request

function check<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw res.error
  return res.data as T
}

/** Fetch every row of a query, 1000 at a time. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchAll<T>(build: () => any): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1)
    if (error) throw error
    out.push(...(data as T[]))
    if (!data || data.length < PAGE) break
  }
  return out
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyRange(q: any, column: string, r: DateRange) {
  if (r.from) q = q.gte(column, r.from)
  if (r.to) q = q.lte(column, r.to)
  return q
}

// ---------------------------------------------------------------- profile
export async function getProfile(userId: string): Promise<Profile | null> {
  const res = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  return check(res) as Profile | null
}

export async function updateProfile(userId: string, patch: Partial<Omit<Profile, 'id' | 'created_at'>>) {
  check(await supabase.from('profiles').update(patch).eq('id', userId))
}

// ------------------------------------------------------------- categories
const catTable = (k: CategoryKind) => (k === 'expense' ? 'expense_categories' : 'income_categories')

export async function listCategories(kind: CategoryKind): Promise<Category[]> {
  const res = await supabase.from(catTable(kind)).select('id, name, is_active, sort_order')
    .order('sort_order').order('name')
  return check(res) as Category[]
}

export async function createCategory(kind: CategoryKind, name: string): Promise<Category> {
  const existing = await listCategories(kind)
  const sort = existing.reduce((m, c) => Math.max(m, c.sort_order), 0) + 1
  const res = await supabase.from(catTable(kind)).insert({ name: name.trim(), sort_order: sort })
    .select('id, name, is_active, sort_order').single()
  return check(res) as Category
}

export async function updateCategory(kind: CategoryKind, id: string, patch: Partial<Pick<Category, 'name' | 'is_active' | 'sort_order'>>) {
  check(await supabase.from(catTable(kind)).update(patch).eq('id', id))
}

export async function categoryUsageCount(kind: CategoryKind, id: string): Promise<number> {
  const table = kind === 'expense' ? 'expense_transactions' : 'income_transactions'
  const { count, error } = await supabase.from(table).select('id', { count: 'exact', head: true }).eq('category_id', id)
  if (error) throw error
  return count ?? 0
}

/** Only works for categories with no records (the database refuses otherwise). */
export async function deleteCategory(kind: CategoryKind, id: string) {
  check(await supabase.from(catTable(kind)).delete().eq('id', id))
}

// ----------------------------------------------------------------- income
type IncomeDb = { id: string; transaction_date: string; category_id: string; amount: number; remark: string | null; recurring_id: string | null; created_at: string }
const mapIncome = (r: IncomeDb): IncomeTx => ({ ...r, amountCents: toCents(r.amount) })

export async function listIncome(range: DateRange): Promise<IncomeTx[]> {
  const rows = await fetchAll<IncomeDb>(() =>
    applyRange(supabase.from('income_transactions')
      .select('id, transaction_date, category_id, amount, remark, recurring_id, created_at'), 'transaction_date', range)
      .order('transaction_date', { ascending: false }).order('created_at', { ascending: false }))
  return rows.map(mapIncome)
}

export interface IncomeInput { transaction_date: string; category_id: string; amountCents: number; remark: string | null }

export async function createIncome(v: IncomeInput) {
  check(await supabase.from('income_transactions').insert({
    transaction_date: v.transaction_date, category_id: v.category_id, amount: fromCents(v.amountCents), remark: v.remark,
  }))
}

export async function updateIncome(id: string, v: IncomeInput) {
  check(await supabase.from('income_transactions').update({
    transaction_date: v.transaction_date, category_id: v.category_id, amount: fromCents(v.amountCents), remark: v.remark,
  }).eq('id', id))
}

export async function deleteIncome(id: string) {
  check(await supabase.from('income_transactions').delete().eq('id', id))
}

// ------------------------------------------------------- recurring income
type RecurringDb = Omit<RecurringIncome, 'amountCents'> & { amount: number }

export async function listRecurring(): Promise<RecurringIncome[]> {
  const res = await supabase.from('recurring_incomes')
    .select('id, category_id, amount, day_of_month, remark, start_month, last_handled_month, is_active')
    .order('created_at')
  return (check(res) as RecurringDb[]).map((r) => ({ ...r, amountCents: toCents(r.amount) }))
}

export interface RecurringInput { category_id: string; amountCents: number; day_of_month: number; remark: string | null; start_month: string; is_active: boolean }

export async function saveRecurring(id: string | null, v: RecurringInput) {
  const row = { category_id: v.category_id, amount: fromCents(v.amountCents), day_of_month: v.day_of_month, remark: v.remark, start_month: v.start_month, is_active: v.is_active }
  if (id) check(await supabase.from('recurring_incomes').update(row).eq('id', id))
  else check(await supabase.from('recurring_incomes').insert(row))
}

export async function deleteRecurring(id: string) {
  check(await supabase.from('recurring_incomes').delete().eq('id', id))
}

/** Create the income record for one month of a recurring template (after the user confirmed). */
export async function confirmRecurring(r: RecurringIncome, month: string, date: string, amountCents: number) {
  check(await supabase.from('income_transactions').insert({
    transaction_date: date, category_id: r.category_id, amount: fromCents(amountCents),
    remark: r.remark, recurring_id: r.id, recurring_month: month,
  }))
  check(await supabase.from('recurring_incomes').update({ last_handled_month: month }).eq('id', r.id))
}

export async function skipRecurring(r: RecurringIncome, month: string) {
  check(await supabase.from('recurring_incomes').update({ last_handled_month: month }).eq('id', r.id))
}

// --------------------------------------------------------------- expenses
type EntryDb = {
  id: string; entry_date: string; remark: string | null; import_batch_id: string | null; created_at: string
  expense_transactions: { category_id: string; amount: number }[]
}

function mapEntry(r: EntryDb): ExpenseEntry {
  const items: Record<string, number> = {}
  let total = 0
  for (const t of r.expense_transactions ?? []) {
    const c = toCents(t.amount)
    items[t.category_id] = (items[t.category_id] ?? 0) + c
    total += c
  }
  return { id: r.id, entry_date: r.entry_date, remark: r.remark, import_batch_id: r.import_batch_id, created_at: r.created_at, items, totalCents: total }
}

export async function listExpenseEntries(range: DateRange): Promise<ExpenseEntry[]> {
  const rows = await fetchAll<EntryDb>(() =>
    applyRange(supabase.from('expense_entries')
      .select('id, entry_date, remark, import_batch_id, created_at, expense_transactions(category_id, amount)'), 'entry_date', range)
      .order('entry_date', { ascending: true }).order('created_at', { ascending: true }))
  return rows.map(mapEntry)
}

export async function getExpenseEntry(id: string): Promise<ExpenseEntry | null> {
  const res = await supabase.from('expense_entries')
    .select('id, entry_date, remark, import_batch_id, created_at, expense_transactions(category_id, amount)')
    .eq('id', id).maybeSingle()
  const row = check(res) as EntryDb | null
  return row ? mapEntry(row) : null
}

export async function getIncome(id: string): Promise<IncomeTx | null> {
  const res = await supabase.from('income_transactions')
    .select('id, transaction_date, category_id, amount, remark, recurring_id, created_at').eq('id', id).maybeSingle()
  const row = check(res) as IncomeDb | null
  return row ? mapIncome(row) : null
}

/** items: category_id → cents (zeros are dropped). Returns the entry id. */
export async function saveExpenseEntry(id: string | null, date: string, remark: string | null, items: Record<string, number>): Promise<string> {
  const payload = Object.entries(items).filter(([, c]) => c > 0).map(([category_id, c]) => ({ category_id, amount: fromCents(c) }))
  const res = await supabase.rpc('save_expense_entry', { p_entry_id: id, p_entry_date: date, p_remark: remark ?? '', p_items: payload })
  return check(res) as string
}

export async function deleteExpenseEntry(id: string) {
  check(await supabase.from('expense_entries').delete().eq('id', id))
}

export async function deleteExpenseItem(id: string) {
  check(await supabase.from('expense_transactions').delete().eq('id', id))
}

// ---------------------------------------------------------------- savings
type SavingsDb = { id: string; transaction_date: string; transaction_type: SavingsType; amount: number; remark: string | null; created_at: string }

export async function listSavings(range: DateRange = { from: null, to: null }): Promise<SavingsRow[]> {
  const rows = await fetchAll<SavingsDb>(() =>
    applyRange(supabase.from('savings_transactions')
      .select('id, transaction_date, transaction_type, amount, remark, created_at'), 'transaction_date', range)
      .order('transaction_date', { ascending: false }).order('created_at', { ascending: false }))
  return rows.map((r) => ({ ...r, amountCents: toCents(r.amount) }))
}

export interface SavingsInput { transaction_date: string; transaction_type: SavingsType; amountCents: number; remark: string | null }

export async function saveSavings(id: string | null, v: SavingsInput) {
  const row = { transaction_date: v.transaction_date, transaction_type: v.transaction_type, amount: fromCents(v.amountCents), remark: v.remark }
  if (id) check(await supabase.from('savings_transactions').update(row).eq('id', id))
  else check(await supabase.from('savings_transactions').insert(row))
}

export async function deleteSavings(id: string) {
  check(await supabase.from('savings_transactions').delete().eq('id', id))
}

// ----------------------------------------------------- unified transactions
export interface TxQuery {
  range: DateRange
  kinds: TxKind[]
  categoryId: string | null
  search: string
  sort: 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'
  page: number
  pageSize: number
}

export async function listTransactions(q: TxQuery): Promise<{ rows: UnifiedTx[]; total: number }> {
  let query = supabase.from('v_transactions')
    .select('id, transaction_date, kind, category, category_id, amount, remark, entry_id, created_at', { count: 'exact' })
  query = applyRange(query, 'transaction_date', q.range)
  if (q.kinds.length && q.kinds.length < 4) query = query.in('kind', q.kinds)
  if (q.categoryId) query = query.eq('category_id', q.categoryId)
  const s = q.search.trim()
  if (s) query = query.ilike('remark', `%${s.replace(/[%_\\]/g, (c) => '\\' + c)}%`)
  const [col, dir] = q.sort.startsWith('date') ? ['transaction_date', q.sort.endsWith('asc')] : ['amount', q.sort.endsWith('asc')]
  query = query.order(col as string, { ascending: dir as boolean }).order('created_at', { ascending: dir as boolean })
  const from = (q.page - 1) * q.pageSize
  const { data, error, count } = await query.range(from, from + q.pageSize - 1)
  if (error) throw error
  const rows = (data as (Omit<UnifiedTx, 'amountCents'> & { amount: number })[]).map((r) => ({ ...r, amountCents: toCents(r.amount) }))
  return { rows, total: count ?? 0 }
}

// ------------------------------------------------------------------ totals
export interface AllTotals { incomeCents: number; expenseCents: number; contributionCents: number; withdrawalCents: number }

export async function getTotals(range: DateRange = { from: null, to: null }): Promise<AllTotals> {
  const [inc, exp, sav] = await Promise.all([
    fetchAll<{ amount: number }>(() => applyRange(supabase.from('income_transactions').select('amount'), 'transaction_date', range).order('id')),
    fetchAll<{ amount: number }>(() => applyRange(supabase.from('expense_transactions').select('amount'), 'transaction_date', range).order('id')),
    fetchAll<{ amount: number; transaction_type: SavingsType }>(() => applyRange(supabase.from('savings_transactions').select('amount, transaction_type'), 'transaction_date', range).order('id')),
  ])
  const sum = (rows: { amount: number }[]) => rows.reduce((t, r) => t + toCents(r.amount), 0)
  return {
    incomeCents: sum(inc),
    expenseCents: sum(exp),
    contributionCents: sum(sav.filter((r) => r.transaction_type === 'contribution')),
    withdrawalCents: sum(sav.filter((r) => r.transaction_type === 'withdrawal')),
  }
}

// ------------------------------------------------------------------ import
export interface ImportPayload {
  filename: string
  sheetName: string
  totalRows: number
  duplicateRows: number
  duplicatesImported: number
  failedRows: number
  entries: { date: string; remark: string | null; items: Record<string, number> }[]
}

export async function importExpenseBatch(p: ImportPayload): Promise<string> {
  const entries = p.entries.map((e) => ({
    date: e.date,
    remark: e.remark ?? '',
    items: Object.entries(e.items).filter(([, c]) => c > 0).map(([category_id, c]) => ({ category_id, amount: fromCents(c) })),
  }))
  const res = await supabase.rpc('import_expense_batch', {
    p_filename: p.filename, p_sheet_name: p.sheetName, p_total_rows: p.totalRows,
    p_duplicate_rows: p.duplicateRows, p_duplicates_imported: p.duplicatesImported,
    p_failed_rows: p.failedRows, p_entries: entries,
  })
  return check(res) as string
}

type ImportDb = Omit<ImportHistoryRow, 'totalCents'> & { total_amount: number }

export async function listImportHistory(): Promise<ImportHistoryRow[]> {
  const res = await supabase.from('import_history').select('*').order('imported_at', { ascending: false }).limit(100)
  return (check(res) as ImportDb[]).map((r) => ({ ...r, totalCents: toCents(r.total_amount) }))
}

export async function undoImport(batchId: string): Promise<number> {
  return check(await supabase.rpc('undo_import', { p_batch_id: batchId })) as number
}

// ----------------------------------------------------------------- analytics

/** Every income, expense and savings amount (lean columns) for the calculations. */
export async function loadFinanceData(openingBalance: number | null | undefined): Promise<FinanceData> {
  const [inc, exp, sav] = await Promise.all([
    fetchAll<{ transaction_date: string; category_id: string; amount: number }>(() =>
      supabase.from('income_transactions').select('transaction_date, category_id, amount').order('id')),
    fetchAll<{ transaction_date: string; category_id: string; entry_id: string; amount: number }>(() =>
      supabase.from('expense_transactions').select('transaction_date, category_id, entry_id, amount').order('id')),
    fetchAll<{ transaction_date: string; transaction_type: SavingsType; amount: number }>(() =>
      supabase.from('savings_transactions').select('transaction_date, transaction_type, amount').order('id')),
  ])
  return {
    income: inc.map((r) => ({ date: r.transaction_date, categoryId: r.category_id, cents: toCents(r.amount) })),
    expenses: exp.map((r) => ({ date: r.transaction_date, categoryId: r.category_id, entryId: r.entry_id, cents: toCents(r.amount) })),
    savings: sav.map((r) => ({ date: r.transaction_date, type: r.transaction_type, cents: toCents(r.amount) })),
    openingCents: toCents(openingBalance ?? 0),
  }
}

// ------------------------------------------------------------------- budgets
type BudgetDb = { id: string; year: number; month: number; category_id: string | null; budget_amount: number }

export async function listBudgets(year?: number, month?: number): Promise<(BudgetItem & { id: string })[]> {
  const rows = await fetchAll<BudgetDb>(() => {
    let q = supabase.from('monthly_budgets').select('id, year, month, category_id, budget_amount')
    if (year !== undefined) q = q.eq('year', year)
    if (month !== undefined) q = q.eq('month', month)
    return q.order('year').order('month')
  })
  return rows.map((r) => ({ id: r.id, year: r.year, month: r.month, categoryId: r.category_id, cents: toCents(r.budget_amount) }))
}

/**
 * Make one month's budgets match `wanted` (categoryId null = overall limit; cents null = remove).
 * Only rows that change are written.
 */
export async function saveMonthBudgets(year: number, month: number, wanted: { categoryId: string | null; cents: number | null }[]) {
  const existing = await listBudgets(year, month)
  for (const w of wanted) {
    const row = existing.find((e) => e.categoryId === w.categoryId)
    if (w.cents === null) {
      if (row) check(await supabase.from('monthly_budgets').delete().eq('id', row.id))
    } else if (row) {
      if (row.cents !== w.cents) check(await supabase.from('monthly_budgets').update({ budget_amount: fromCents(w.cents) }).eq('id', row.id))
    } else {
      check(await supabase.from('monthly_budgets').insert({ year, month, category_id: w.categoryId, budget_amount: fromCents(w.cents) }))
    }
  }
}

export async function listDefaultBudgets(): Promise<{ id: string; categoryId: string | null; cents: number }[]> {
  const res = await supabase.from('default_budgets').select('id, category_id, budget_amount')
  return (check(res) as { id: string; category_id: string | null; budget_amount: number }[])
    .map((r) => ({ id: r.id, categoryId: r.category_id, cents: toCents(r.budget_amount) }))
}

export async function saveDefaultBudgets(wanted: { categoryId: string | null; cents: number | null }[]) {
  const existing = await listDefaultBudgets()
  for (const w of wanted) {
    const row = existing.find((e) => e.categoryId === w.categoryId)
    if (w.cents === null) {
      if (row) check(await supabase.from('default_budgets').delete().eq('id', row.id))
    } else if (row) {
      if (row.cents !== w.cents) check(await supabase.from('default_budgets').update({ budget_amount: fromCents(w.cents) }).eq('id', row.id))
    } else {
      check(await supabase.from('default_budgets').insert({ category_id: w.categoryId, budget_amount: fromCents(w.cents) }))
    }
  }
}

export async function deleteMyAccount() {
  check(await supabase.rpc('delete_my_account'))
}
