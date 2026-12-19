import * as React from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { Alert, Spinner } from '@/components/ui/misc'
import { appBaseUrl, supabase } from '@/lib/supabase'
import { authErrorMessage } from '@/lib/utils'

export default function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [unconfirmed, setUnconfirmed] = React.useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null); setUnconfirmed(false)
    if (!email.trim() || !password) { setError('Enter your email and password.'); return }
    setBusy(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) {
      if (/email not confirmed/i.test(error.message)) { setUnconfirmed(true); return }
      setError(/invalid login credentials/i.test(error.message) ? 'Email or password is incorrect.' : error.message)
      return
    }
    const from = (location.state as { from?: string } | null)?.from
    navigate(from && from !== '/login' ? from : '/', { replace: true })
  }

  async function resend() {
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: appBaseUrl() } })
    if (error) toast.error(authErrorMessage(error.message))
    else toast.success('Confirmation email sent again. Check your inbox.')
  }

  return (
    <AuthLayout
      title="Welcome back"
      description="Log in to manage your money."
      footer={<>New to MyFinance? <Link to="/register" className="font-medium text-primary hover:underline">Create an account</Link></>}
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <Alert variant="error">{error}</Alert>}
        {unconfirmed && (
          <Alert variant="warning" title="Please confirm your email first">
            We sent you a confirmation link when you registered.{' '}
            <button type="button" className="font-medium underline" onClick={resend}>Send it again</button>
          </Alert>
        )}
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <div className="flex justify-end">
          <Link to="/forgot-password" className="text-sm font-medium text-primary hover:underline">Forgot password?</Link>
        </div>
        <Button type="submit" className="w-full" disabled={busy}>{busy && <Spinner />} Log in</Button>
      </form>
    </AuthLayout>
  )
}
