import * as React from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { getProfile } from '@/lib/api'
import type { Profile } from '@/lib/types'
import type { DateFormat } from '@/lib/dates'

interface AuthState {
  session: Session | null
  user: User | null
  profile: Profile | null
  loading: boolean
  /** True after the user opened a password-reset link. */
  recovery: boolean
  clearRecovery: () => void
  refreshProfile: () => Promise<void>
  signOut: () => Promise<void>
  dateFormat: DateFormat
}

const AuthContext = React.createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<Session | null>(null)
  const [profile, setProfile] = React.useState<Profile | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [recovery, setRecovery] = React.useState(() => new URLSearchParams(window.location.search).get('recovery') === '1')

  const loadProfile = React.useCallback(async (uid: string | undefined) => {
    if (!uid) { setProfile(null); return }
    try { setProfile(await getProfile(uid)) } catch { setProfile(null) }
  }, [])

  React.useEffect(() => {
    let active = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return
      setSession(data.session)
      await loadProfile(data.session?.user.id)
      if (active) setLoading(false)
      cleanAuthParams()
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED' || event === 'SIGNED_OUT') {
        // Defer: calling Supabase inside this callback can deadlock.
        setTimeout(() => loadProfile(s?.user.id), 0)
      }
    })
    return () => { active = false; sub.subscription.unsubscribe() }
  }, [loadProfile])

  const value: AuthState = {
    session,
    user: session?.user ?? null,
    profile,
    loading,
    recovery,
    clearRecovery: () => setRecovery(false),
    refreshProfile: () => loadProfile(session?.user.id),
    signOut: async () => { await supabase.auth.signOut(); setProfile(null) },
    dateFormat: profile?.date_format ?? 'DD/MM/YYYY',
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

/** Remove ?code=…&recovery=1 from the address bar after Supabase has used them. */
function cleanAuthParams() {
  const url = new URL(window.location.href)
  let changed = false
  for (const k of ['code', 'recovery', 'error', 'error_code', 'error_description']) {
    if (url.searchParams.has(k)) { url.searchParams.delete(k); changed = true }
  }
  if (changed) window.history.replaceState(window.history.state, '', url.toString())
}

export function useAuth() {
  const ctx = React.useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
