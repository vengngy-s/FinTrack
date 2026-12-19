import * as React from 'react'
import { useAuth } from '@/contexts/AuthContext'
import * as api from '@/lib/api'
import type { BudgetItem, FinanceData } from '@/lib/analytics'
import { errorMessage } from '@/lib/utils'

/** Loads every amount once; pages then filter and summarise in the browser. */
export function useFinanceData() {
  const { profile } = useAuth()
  const [data, setData] = React.useState<FinanceData | null>(null)
  const [budgets, setBudgets] = React.useState<BudgetItem[]>([])
  const [error, setError] = React.useState<string | null>(null)
  const reload = React.useCallback(async () => {
    try {
      const [d, b] = await Promise.all([api.loadFinanceData(profile?.opening_balance), api.listBudgets()])
      setData(d); setBudgets(b); setError(null)
    } catch (e) { setError(errorMessage(e)) }
  }, [profile?.opening_balance])
  React.useEffect(() => { void reload() }, [reload])
  return { data, budgets, error, reload }
}

/** Remembers the chosen period per page on this device. */
export function usePersistentState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = React.useState<T>(() => {
    try { const s = localStorage.getItem(key); return s ? (JSON.parse(s) as T) : initial } catch { return initial }
  })
  const set = React.useCallback((nv: T) => { setV(nv); try { localStorage.setItem(key, JSON.stringify(nv)) } catch { /* ignore */ } }, [key])
  return [v, set]
}
