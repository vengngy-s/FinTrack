import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Values come from .env.local (locally) or the GitHub Actions secrets (online).
// Trim them, because a pasted secret often carries a stray space or line break.
const rawUrl = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '').trim().replace(/\/+$/, '')
// Accept just the project ID ("abcdxyz…") as well as the full https://abcdxyz….supabase.co URL.
const url = /^[a-z0-9]{15,40}$/.test(rawUrl) ? `https://${rawUrl}.supabase.co` : rawUrl
const anonKey = ((import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '').trim()

/** Explains what is wrong with the connection settings, or null when they look right. Never reveals the key. */
function checkConfig(): string | null {
  if (!url && !anonKey) return 'Both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are missing.'
  if (!url) return 'VITE_SUPABASE_URL is missing.'
  if (!anonKey) return 'VITE_SUPABASE_ANON_KEY is missing.'
  if (url.includes('your-project-ref')) return 'VITE_SUPABASE_URL still has the example value from .env.example.'
  if (url.startsWith('eyJ') || url.startsWith('sb_')) return 'VITE_SUPABASE_URL contains a key, not a URL. The two values look swapped.'
  if (!/^https?:\/\/[^\s/]+$/.test(url)) return `VITE_SUPABASE_URL must look like https://abcdxyz.supabase.co (it is currently “${url.slice(0, 60)}”).`
  if (anonKey.startsWith('http')) return 'VITE_SUPABASE_ANON_KEY contains a URL, not a key. The two values look swapped.'
  if (anonKey.startsWith('sb_secret_')) return 'VITE_SUPABASE_ANON_KEY is a SECRET key. Never put it in a website. Use the anon / publishable key instead, and rotate the secret key in Supabase.'
  if (anonKey.startsWith('eyJ')) {
    try {
      const payload = JSON.parse(atob(anonKey.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
      if (payload.role === 'service_role') return 'VITE_SUPABASE_ANON_KEY is the service_role key. Never put it in a website. Use the anon public key instead, and rotate the service_role key in Supabase.'
    } catch {
      return 'VITE_SUPABASE_ANON_KEY is not a valid key. Copy it again from Supabase → Project Settings → API Keys.'
    }
  } else if (!anonKey.startsWith('sb_publishable_')) {
    return 'VITE_SUPABASE_ANON_KEY doesn’t look like a Supabase key (it should start with “eyJ” or “sb_publishable_”).'
  }
  return null
}

let problem = checkConfig()
let client: SupabaseClient | null = null
if (!problem) {
  try {
    client = createClient(url, anonKey, {
      auth: {
        // PKCE puts the email-link code in "?code=" instead of the URL hash,
        // which keeps it from clashing with HashRouter's "#/route".
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  } catch (e) {
    problem = `Could not connect to Supabase: ${(e as Error).message}`
  }
}

/** Why the app can't start, or null when the configuration is fine. */
export const configProblem: string | null = problem
export const isSupabaseConfigured = problem === null

// Only the public anon key is used in the browser. All data is protected by RLS.
// When misconfigured, a harmless placeholder keeps imports working while the
// configuration screen is shown instead of the app.
export const supabase: SupabaseClient = client ?? createClient('http://localhost:54321', 'placeholder-key')

/** Public URL of the app (e.g. https://user.github.io/FinTrack/), used in auth emails. */
export function appBaseUrl(): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}`
}
