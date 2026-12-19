import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** False until .env.local (or the GitHub secrets) contain real values. */
export const isSupabaseConfigured = Boolean(url && anonKey && !url.includes('your-project-ref'))

// Only the public anon key is used in the browser. All data is protected by RLS.
export const supabase = createClient(url || 'http://localhost:54321', anonKey || 'missing-key', {
  auth: {
    // PKCE puts the email-link code in "?code=" instead of the URL hash,
    // which keeps it from clashing with HashRouter's "#/route".
    flowType: 'pkce',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
})

/** Public URL of the app (e.g. https://user.github.io/myfinance/), used in auth emails. */
export function appBaseUrl(): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}`
}
