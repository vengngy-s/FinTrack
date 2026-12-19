import { Logo } from '@/components/layout/Logo'

export default function ConfigNeededPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-lg rounded-2xl border bg-white p-8 shadow-sm">
        <Logo />
        <h1 className="mt-6 text-xl font-bold">MyFinance needs configuration</h1>
        <p className="mt-2 text-sm text-muted-foreground">The Supabase connection details are missing.</p>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm">
          <li><strong>On your computer:</strong> copy <code>.env.example</code> to <code>.env.local</code>, fill in <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, then restart <code>npm run dev</code>.</li>
          <li><strong>On GitHub Pages:</strong> add both values under Settings → Secrets and variables → Actions, then re-run the deploy workflow.</li>
        </ul>
      </div>
    </div>
  )
}
