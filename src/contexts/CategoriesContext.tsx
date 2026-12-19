import * as React from 'react'
import { listCategories } from '@/lib/api'
import type { Category } from '@/lib/types'
import { useAuth } from './AuthContext'

interface CategoriesState {
  expense: Category[]
  income: Category[]
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
  expenseName: (id: string) => string
  incomeName: (id: string) => string
}

const Ctx = React.createContext<CategoriesState | null>(null)

export function CategoriesProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const [expense, setExpense] = React.useState<Category[]>([])
  const [income, setIncome] = React.useState<Category[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const refresh = React.useCallback(async () => {
    if (!user) return
    try {
      const [e, i] = await Promise.all([listCategories('expense'), listCategories('income')])
      setExpense(e); setIncome(i); setError(null)
    } catch (err) {
      setError((err as Error).message ?? 'Could not load categories')
    } finally {
      setLoading(false)
    }
  }, [user])

  React.useEffect(() => { void refresh() }, [refresh])

  const value = React.useMemo<CategoriesState>(() => {
    const en = new Map(expense.map((c) => [c.id, c.name]))
    const inn = new Map(income.map((c) => [c.id, c.name]))
    return {
      expense, income, loading, error, refresh,
      expenseName: (id) => en.get(id) ?? 'Unknown',
      incomeName: (id) => inn.get(id) ?? 'Unknown',
    }
  }, [expense, income, loading, error, refresh])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useCategories() {
  const ctx = React.useContext(Ctx)
  if (!ctx) throw new Error('useCategories must be used inside CategoriesProvider')
  return ctx
}
