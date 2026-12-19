import type { Category } from '../types'

export type Target =
  | { type: 'ignore' }
  | { type: 'no' }
  | { type: 'date' }
  | { type: 'total' }
  | { type: 'remark' }
  | { type: 'category'; categoryId: string }
  | { type: 'new'; name: string }

export type Mapping = Target[] // index = column index

export const normalizeHeader = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

const SPECIAL: Record<string, Target['type']> = {
  no: 'no', number: 'no', num: 'no', id: 'no', sn: 'no', sno: 'no',
  date: 'date', day: 'date', transactiondate: 'date', expensedate: 'date',
  total: 'total', totals: 'total', sum: 'total', grandtotal: 'total', totalamount: 'total', dailytotal: 'total',
  remark: 'remark', remarks: 'remark', note: 'remark', notes: 'remark', description: 'remark', comment: 'remark', comments: 'remark', memo: 'remark',
}

/** Extra spellings people use for the default categories (normalized → normalized category name). */
const ALIASES: Record<string, string> = {
  skincare: 'skincare', skin: 'skincare',
  foodwork: 'foodwork', workfood: 'foodwork', lunchwork: 'foodwork',
  foodoutdoor: 'foodoutdoor', outdoorfood: 'foodoutdoor', eatout: 'foodoutdoor', eatingout: 'foodoutdoor',
  event: 'eventregistration', events: 'eventregistration', registration: 'eventregistration', eventregistrations: 'eventregistration', eventfee: 'eventregistration',
  homefood: 'homefood', groceries: 'homefood', grocery: 'homefood',
  petrol: 'petrol', fuel: 'petrol', gas: 'petrol', gasoline: 'petrol',
  drink: 'drink', drinks: 'drink', coffee: 'drink',
  utility: 'utilities', utilities: 'utilities', bills: 'utilities',
  medicine: 'medicine', medicines: 'medicine', medical: 'medicine', health: 'medicine',
  subscription: 'subscription', subscriptions: 'subscription',
  other: 'other', others: 'other', misc: 'other', miscellaneous: 'other',
}

export function autoMap(headers: unknown[], categories: Category[]): Mapping {
  const byName = new Map(categories.map((c) => [normalizeHeader(c.name), c]))
  const used = new Set<string>()
  return headers.map((h) => {
    const n = normalizeHeader(h)
    const special = SPECIAL[n] ?? (n.startsWith('no') && n.length <= 3 ? 'no' : undefined)
    if (special) {
      if (used.has(special)) return { type: 'ignore' }
      used.add(special)
      return { type: special } as Target
    }
    const singular = n.endsWith('s') ? n.slice(0, -1) : n
    const cat = byName.get(n) ?? byName.get(singular) ?? byName.get(ALIASES[n] ?? '') ?? byName.get(n + 's')
    if (cat && !used.has(cat.id)) {
      used.add(cat.id)
      return { type: 'category', categoryId: cat.id }
    }
    return { type: 'ignore' }
  })
}

export function targetKey(t: Target): string {
  if (t.type === 'category') return `cat:${t.categoryId}`
  if (t.type === 'new') return `new:${t.name.trim().toLowerCase()}`
  return t.type
}

/** Problems that block moving on from the mapping step. */
export function mappingProblems(m: Mapping): string[] {
  const out: string[] = []
  if (!m.some((t) => t.type === 'date')) out.push('Choose which column holds the Date.')
  if (!m.some((t) => t.type === 'category' || t.type === 'new')) out.push('Map at least one column to an expense category.')
  const seen = new Map<string, number>()
  for (const t of m) if (t.type !== 'ignore') seen.set(targetKey(t), (seen.get(targetKey(t)) ?? 0) + 1)
  for (const [k, n] of seen) if (n > 1) out.push(`Two columns are mapped to the same field (${k.replace(/^cat:|^new:/, '')}). Each field can be used once.`)
  for (const t of m) if (t.type === 'new' && !t.name.trim()) out.push('Give the new category a name.')
  return out
}
