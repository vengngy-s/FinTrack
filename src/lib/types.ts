import type { DateFormat } from './dates'

export interface Profile {
  id: string
  full_name: string
  email: string | null
  avatar_url: string | null
  date_format: DateFormat
  allow_savings_overdraft: boolean
  opening_balance: number
  opening_balance_date: string | null
  created_at: string
}

export type CategoryKind = 'expense' | 'income'

export interface Category {
  id: string
  name: string
  is_active: boolean
  sort_order: number
}

export interface IncomeTx {
  id: string
  transaction_date: string
  category_id: string
  amountCents: number
  remark: string | null
  recurring_id: string | null
  created_at: string
}

export interface RecurringIncome {
  id: string
  category_id: string
  amountCents: number
  day_of_month: number
  remark: string | null
  start_month: string
  last_handled_month: string | null
  is_active: boolean
}

export interface ExpenseEntry {
  id: string
  entry_date: string
  remark: string | null
  import_batch_id: string | null
  created_at: string
  /** category_id → amount in cents */
  items: Record<string, number>
  totalCents: number
}

export type SavingsType = 'contribution' | 'withdrawal'

export interface SavingsRow {
  id: string
  transaction_date: string
  transaction_type: SavingsType
  amountCents: number
  remark: string | null
  created_at: string
}

export type TxKind = 'income' | 'expense' | 'savings_contribution' | 'savings_withdrawal'

export interface UnifiedTx {
  id: string
  transaction_date: string
  kind: TxKind
  category: string
  category_id: string | null
  amountCents: number
  remark: string | null
  entry_id: string | null
  created_at: string
}

export interface ImportHistoryRow {
  id: string
  filename: string
  sheet_name: string | null
  imported_at: string
  total_rows: number
  successful_rows: number
  duplicate_rows: number
  duplicates_imported: number
  failed_rows: number
  totalCents: number
}

export interface DateRange {
  from: string | null
  to: string | null
}
