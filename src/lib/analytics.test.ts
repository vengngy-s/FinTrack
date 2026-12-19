import { describe as suite, expect, it } from 'vitest'
import { describe, pctChange, quantileSorted } from './stats'
import { comparePeriods, dayCount, presetRange, previousRange } from './periods'
import { budgetStatus, formatUtilization, utilization } from './budget'
import { balancesAsOf, budgetLines, categoryStats, descriptiveTable, insights, monthlySeries, performance, totals, trendMonths, type FinanceData } from './analytics'

suite('descriptive statistics', () => {
  it('matches Excel for a known sample', () => {
    // Excel: =QUARTILE.INC({2,4,4,5,7,9},1) = 4, ,2 = 4.5, ,3 = 6.5 ; VAR.S = 6.1666…; STDEV.S = 2.4833…
    const d = describe([4, 2, 9, 4, 7, 5])
    expect(d).toMatchObject({ count: 6, sum: 31, min: 2, max: 9, range: 7, q1: 4, q2: 4.5, median: 4.5, q3: 6.5, iqr: 2.5 })
    expect(d.mean).toBeCloseTo(5.1666667, 6)
    expect(d.variance).toBeCloseTo(6.1666667, 6)
    expect(d.sd).toBeCloseTo(2.4832774, 6)
  })
  it('handles tiny samples', () => {
    expect(describe([]).mean).toBeNull()
    expect(describe([500])).toMatchObject({ count: 1, mean: 500, median: 500, q1: 500, q3: 500, variance: null, sd: null, range: 0 })
    expect(quantileSorted([1, 2, 3, 4], 0.25)).toBe(1.75)
  })
  it('percentage change is N/A from zero', () => {
    expect(pctChange(0, 100)).toBeNull()
    expect(pctChange(200, 150)).toBe(-25)
  })
})

suite('periods', () => {
  const today = '2026-12-19'
  it('builds presets', () => {
    expect(presetRange('this_month', today)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(presetRange('last_month', today)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(presetRange('last_3_months', today)).toEqual({ from: '2026-10-01', to: '2026-12-31' })
    expect(presetRange('last_6_months', today)).toEqual({ from: '2026-07-01', to: '2026-12-31' })
    expect(presetRange('previous_year', today)).toEqual({ from: '2025-01-01', to: '2025-12-31' })
    expect(presetRange('last_month', '2027-01-05')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })
  it('finds the previous comparable period', () => {
    expect(previousRange({ from: '2026-12-01', to: '2026-12-31' })).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(previousRange({ from: '2026-10-01', to: '2026-12-31' })).toEqual({ from: '2026-07-01', to: '2026-09-30' })
    expect(previousRange({ from: '2026-12-10', to: '2026-12-19' })).toEqual({ from: '2026-11-30', to: '2026-12-09' })
    expect(dayCount({ from: '2026-12-01', to: '2026-12-31' })).toBe(31)
  })
  it('compares month, quarter and year', () => {
    expect(comparePeriods('quarter', today)).toMatchObject({ current: { from: '2026-10-01', to: '2026-12-31' }, previous: { from: '2026-07-01', to: '2026-09-30' }, currentLabel: 'Q4 2026', previousLabel: 'Q3 2026' })
    expect(comparePeriods('quarter', '2027-02-01')).toMatchObject({ previous: { from: '2026-10-01', to: '2026-12-31' }, previousLabel: 'Q4 2026' })
    expect(comparePeriods('year', today).previous).toEqual({ from: '2025-01-01', to: '2025-12-31' })
  })
})

suite('budget thresholds', () => {
  it('uses the 70 / 90 / 100 % bands', () => {
    expect(budgetStatus(69.9)).toBe('normal')
    expect(budgetStatus(70)).toBe('approaching')
    expect(budgetStatus(89.99)).toBe('approaching')
    expect(budgetStatus(90)).toBe('almost')
    expect(budgetStatus(100)).toBe('exceeded')
    expect(budgetStatus(null)).toBe('none')
    expect(utilization(5000, 10000)).toBe(50)
    expect(utilization(1, 0)).toBe(Infinity)
    expect(formatUtilization(Infinity)).toBe('> 100%')
  })
})

const data: FinanceData = {
  openingCents: 10000,
  income: [
    { date: '2026-11-01', categoryId: 'sal', cents: 60000 },
    { date: '2026-12-01', categoryId: 'sal', cents: 60000 },
    { date: '2026-12-10', categoryId: 'oth', cents: 5000 },
  ],
  expenses: [
    { date: '2026-11-05', categoryId: 'food', entryId: 'n1', cents: 1000 },
    { date: '2026-12-01', categoryId: 'food', entryId: 'e1', cents: 1500 },
    { date: '2026-12-01', categoryId: 'fuel', entryId: 'e1', cents: 500 },
    { date: '2026-12-01', categoryId: 'food', entryId: 'e2', cents: 300 },
    { date: '2026-12-03', categoryId: 'food', entryId: 'e3', cents: 1000 },
    { date: '2026-12-03', categoryId: 'subs', entryId: 'e3', cents: 999 },
  ],
  savings: [
    { date: '2026-11-02', type: 'contribution', cents: 10000 },
    { date: '2026-12-02', type: 'contribution', cents: 5000 },
    { date: '2026-12-15', type: 'withdrawal', cents: 2000 },
  ],
}
const dec = { from: '2026-12-01', to: '2026-12-31' }

suite('financial analytics', () => {
  it('totals a period without mixing in transfers', () => {
    expect(totals(data, dec)).toEqual({ income: 65000, expenses: 4299, contributions: 5000, withdrawals: 2000 })
  })
  it('computes balances as of the end of the period', () => {
    // opening 100 + income 1250 − expenses 52.99 − contributions 150 + withdrawals 20
    expect(balancesAsOf(data, '2026-12-31')).toEqual({ savings: 13000, available: 10000 + 125000 - 5299 - 15000 + 2000 })
  })
  it('builds monthly series with a running savings balance', () => {
    const rows = monthlySeries(data, ['2026-11', '2026-12'])
    expect(rows.map((r) => [r.month, r.income, r.expenses, r.contributions, r.savingsBalance])).toEqual([
      ['2026-11', 60000, 1000, 10000, 10000],
      ['2026-12', 65000, 4299, 5000, 13000],
    ])
    expect(trendMonths(dec)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'])
  })
  it('ranks categories with transaction-level stats', () => {
    const cats = categoryStats(data.expenses.filter((x) => x.date >= dec.from))
    expect(cats.map((c) => [c.categoryId, c.total, c.count])).toEqual([['food', 2800, 3], ['subs', 999, 1], ['fuel', 500, 1]])
    expect(cats[0].stats.median).toBe(1000)
    expect(cats[0].share).toBeCloseTo((2800 / 4299) * 100)
  })
  it('uses the right observation unit in each row', () => {
    const t = Object.fromEntries(descriptiveTable(data, dec).map((r) => [r.key, r.stats]))
    expect(t.tx.count).toBe(5)
    expect(t.records.count).toBe(3)          // e1 = 20.00, e2 = 3.00, e3 = 19.99
    expect(t.records.max).toBe(2000)
    expect(t.daily.count).toBe(2)            // 01/12 and 03/12 only — empty days are not zeros
    expect(t.daily.sum).toBe(4299)
    expect(t.monthly.count).toBe(1)
    expect(t.income.count).toBe(2)
  })
  it('measures performance', () => {
    const p = performance(data, dec)
    expect(p.spendingDays).toBe(2)
    expect(p.avgDailySpendingDay).toBeCloseTo(4299 / 2)
    expect(p.avgDailyCalendar).toBeCloseTo(4299 / 31)
    expect(p.highestDay).toEqual({ date: '2026-12-01', cents: 2300 })
    expect(p.lowestDay).toEqual({ date: '2026-12-03', cents: 1999 })
    expect(p.savingsRate).toBeCloseTo((5000 / 65000) * 100)
  })
  it('compares spending with budgets', () => {
    const b = budgetLines(data.expenses, [
      { year: 2026, month: 12, categoryId: null, cents: 5000 },
      { year: 2026, month: 12, categoryId: 'food', cents: 3000 },
      { year: 2026, month: 11, categoryId: 'food', cents: 100 },
    ], 2026, 12, ['food', 'fuel'])
    expect(b.overall).toMatchObject({ budget: 5000, spent: 4299, remaining: 701, status: 'approaching' })
    expect(b.categories.find((c) => c.categoryId === 'food')).toMatchObject({ budget: 3000, spent: 2800, status: 'almost' })
    expect(b.categories.find((c) => c.categoryId === 'fuel')).toMatchObject({ budget: null, status: 'none' })
    expect(b.effectiveTotal).toBe(5000)
  })
  it('only states insights the data supports', () => {
    const name = (id: string) => ({ food: 'Food - Outdoor', fuel: 'Petrol', subs: 'Subscription' }[id] ?? id)
    const list = insights(data, dec, name)
    expect(list[0]).toBe('Your highest expense category is Food - Outdoor, at $28.00 (65.1% of your spending).')
    expect(list.join('\n')).toMatch(/Subscription spending represents 23\.2% of total expenses/)
    expect(list.join('\n')).toMatch(/You spent \$18\.00 more on Food - Outdoor/)
    expect(list.join('\n')).toMatch(/savings rate dropped from 16\.7% to 7\.7%/)
    expect(insights({ ...data, income: [], expenses: [], savings: [] }, dec, name)).toEqual([])
  })
})
