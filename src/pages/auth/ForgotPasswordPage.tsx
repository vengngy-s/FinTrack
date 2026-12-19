import * as React from 'react'
import { Link } from 'react-router-dom'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { Alert, Spinner } from '@/components/ui/misc'
import { appBaseUrl, supabase } from '@/lib/supabase'
import { authErrorMessage } from '@/lib/utils'

export default function ForgotPasswordPage() {
  const [email, setEmail] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [sent, setSent] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter a valid email address.'); return }
    setBusy(true); setError(null)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${appBaseUrl()}?recovery=1` })
    setBusy(false)
    if (error) setError(authErrorMessage(error.message))
    else setSent(true)
  }

  return (
    <AuthLayout
      title="Reset your password"
      description="We’ll email you a link to choose a new password."
      footer={<Link to="/login" className="font-medium text-primary hover:underline">Back to log in</Link>}
    >
      {sent ? (
        <Alert variant="info" title="Check your email">
          If an account exists for <strong>{email.trim()}</strong>, a reset link is on its way. Open it in <strong>this same browser</strong>.
        </Alert>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {error && <Alert variant="error">{error}</Alert>}
          <Field label="Email" htmlFor="email">
            <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Button type="submit" className="w-full" disabled={busy}>{busy && <Spinner />} Send reset link</Button>
        </form>
      )}
    </AuthLayout>
  )
}
