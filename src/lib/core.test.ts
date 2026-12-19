import { describe, expect, it } from 'vitest'
import { formatUSD, parseMoneyInput, toCents } from './money'
import { formatDate, monthsBetween, periodRange } from './dates'
import { formatPercent, lowestSavingsBalance, summarize } from './finance'
import { pendingMonths, recurringDate } from './recurring'
import { aggregateEntries, parseExpenseCell, visibleColumns } from './expenses'

describe('money (USD only)', () => {
  it('formats with two decimals', () => {
    expect(formatUSD(1000)).toBe('$10.00')
    expect(formatUSD(15050)).toBe('$150.50')
    expect(formatUSD(125000)).toBe('$1,250.00')
    expect(formatUSD(-2000)).toBe('-$20.00')
  })
  it('avoids floating point errors', () => {
    expect(toCents(0.1) + toCents(0.2)).toBe(30)
    expect(toCents('19.99')).toBe(1999)
    expect(toCents(1.01)).toBe(101)
  })
  it('parses user input', () => {
    expect(parseMoneyInput('12')).toEqual({ ok: true, cents: 1200 })
    expect(parseMoneyInput('$1,250.5')).toEqual({ ok: true, cents: 125050 })
    expect(parseMoneyInput('.5')).toEqual({ ok: true, cents: 50 })
    expect(parseMoneyInput('-3').ok).toBe(false)
    expect(parseMoneyInput('1.234').ok).toBe(false)
    expect(parseMoneyInput('abc').ok).toBe(false)
    expect(parseMoneyInput('0').ok).toBe(false)
    expect(parseMoneyInput('', { allowEmpty: true })).toEqual({ ok: true, cents: 0 })
  })
})

describe('dates', () => {
  it('formats plain dates without time zone shifts', () => {
    expect(formatDate('2026-12-01')).toBe('01/12/2026')
    expect(formatDate('2026-12-01', 'MM/DD/YYYY')).toBe('12/01/2026')
  })
  it('builds period ranges', () => {
    expect(periodRange({ year: 2026, month: 2 })).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(periodRange({ year: 2024, month: 2 })).toEqual({ from: '2024-02-01', to: '2024-02-29' })
    expect(periodRange({ year: 2026, month: 'all' })).toEqual({ from: '2026-01-01', to: '2026-12-31' })
    expect(periodRange({ year: 'all', month: 3 })).toEqual({ from: null, to: null })
    expect(monthsBetween('2026-11-01', '2027-01-15')).toEqual(['2026-11-01', '2026-12-01', '2027-01-01'])
  })
})

describe('financial rules', () => {
  // Spec example: salary 600 + other 50; expenses 49; savings +100 +50 −20
  const s = summarize({ incomeCents: 65000, expenseCents: 4900, contributionCents: 15000, withdrawalCents: 2000 })
  it('never treats savings transfers as income or expenses', () => {
    expect(s.totalIncome).toBe(65000)
    expect(s.totalExpenses).toBe(4900)
    expect(s.savingsBalance).toBe(13000)
    // 650 − 49 − 150 + 20 = 471
    expect(s.availableBalance).toBe(47100)
  })
  it('calculates savings rate and handles zero income', () => {
    expect(s.savingsRate).toBeCloseTo((150 / 650) * 100)
    expect(formatPercent(s.savingsRate)).toBe('23.1%')
    const z = summarize({ incomeCents: 0, expenseCents: 100, contributionCents: 0, withdrawalCents: 0 })
    expect(z.savingsRate).toBeNull()
    expect(formatPercent(z.savingsRate)).toBe('N/A')
  })
  it('includes the opening balance', () => {
    expect(summarize({ incomeCents: 0, expenseCents: 500, contributionCents: 0, withdrawalCents: 0, openingBalanceCents: 10000 }).availableBalance).toBe(9500)
  })
  it('finds the lowest end-of-day savings balance', () => {
    const rows = [
      { transaction_date: '2026-12-01', transaction_type: 'contribution' as const, amountCents: 10000 },
      { transaction_date: '2026-12-15', transaction_type: 'withdrawal' as const, amountCents: 2000 },
    ]
    expect(lowestSavingsBalance(rows).minBalance).toBe(8000)
    expect(lowestSavingsBalance([...rows, { transaction_date: '2026-11-30', transaction_type: 'withdrawal', amountCents: 100 }])).toEqual({ minBalance: -100, date: '2026-11-30' })
    // same-day contribution and withdrawal net out
    expect(lowestSavingsBalance([{ transaction_date: '2026-12-01', transaction_type: 'withdrawal', amountCents: 500 }, { transaction_date: '2026-12-01', transaction_type: 'contribution', amountCents: 500 }]).minBalance).toBe(0)
  })
})

describe('recurring salary', () => {
  const base = { is_active: true, start_month: '2026-10-01', last_handled_month: null }
  it('lists months waiting for confirmation', () => {
    expect(pendingMonths(base, '2026-12-18')).toEqual(['2026-10-01', '2026-11-01', '2026-12-01'])
    expect(pendingMonths({ ...base, last_handled_month: '2026-11-01' }, '2026-12-18')).toEqual(['2026-12-01'])
    expect(pendingMonths({ ...base, last_handled_month: '2026-12-01' }, '2026-12-18')).toEqual([])
    expect(pendingMonths({ ...base, is_active: false }, '2026-12-18')).toEqual([])
    expect(pendingMonths({ ...base, start_month: '2027-01-01' }, '2026-12-18')).toEqual([])
  })
  it('clamps the day to the month length', () => {
    expect(recurringDate('2026-02-01', 31)).toBe('2026-02-28')
    expect(recurringDate('2026-12-01', 1)).toBe('2026-12-01')
  })
})

describe('expense table helpers', () => {
  it('adds up several purchases typed in one cell', () => {
    expect(parseExpenseCell('2+1.5')).toEqual({ ok: true, cents: 350 })
    expect(parseExpenseCell('')).toEqual({ ok: true, cents: 0 })
    expect(parseExpenseCell('2+').ok).toBe(false)
    expect(parseExpenseCell('-2').ok).toBe(false)
  })
  const e = (date: string, items: Record<string, number>) => ({ id: date, entry_date: date, remark: null, import_batch_id: null, created_at: date, items, totalCents: Object.values(items).reduce((a, b) => a + b, 0) })
  it('aggregates daily, monthly and yearly', () => {
    const list = [e('2026-12-01', { a: 1500, b: 200 }), e('2026-12-01', { a: 500 }), e('2026-11-30', { b: 100 })]
    expect(aggregateEntries(list, 'daily').find((r) => r.key === '2026-12-01')).toMatchObject({ count: 2, totalCents: 2200, items: { a: 2000, b: 200 } })
    expect(aggregateEntries(list, 'monthly').map((r) => [r.key, r.totalCents])).toEqual([['2026-12', 2200], ['2026-11', 100]])
    expect(aggregateEntries(list, 'yearly')).toHaveLength(1)
  })
  it('shows inactive categories only when they hold amounts', () => {
    const cats = [{ id: 'a', name: 'A', is_active: true, sort_order: 1 }, { id: 'b', name: 'B', is_active: false, sort_order: 2 }, { id: 'c', name: 'C', is_active: false, sort_order: 3 }]
    expect(visibleColumns(cats, [e('2026-12-01', { b: 100 })]).map((c) => c.id)).toEqual(['a', 'b'])
  })
})
