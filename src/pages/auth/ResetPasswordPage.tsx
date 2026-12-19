import * as React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { Alert, Spinner } from '@/components/ui/misc'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { validatePassword } from './RegisterPage'

export default function ResetPasswordPage() {
  const { session, loading, clearRecovery } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = React.useState('')
  const [confirm, setConfirm] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  if (loading) return <AuthLayout title="Reset your password"><div className="flex justify-center"><Spinner /></div></AuthLayout>

  if (!session) {
    return (
      <AuthLayout title="Link expired" footer={<Link to="/login" className="font-medium text-primary hover:underline">Back to log in</Link>}>
        <Alert variant="warning">
          This reset link is invalid or has expired. Reset links only work once, and only in the browser where you requested them.
        </Alert>
        <Button asChild className="mt-4 w-full" onClick={clearRecovery}><Link to="/forgot-password">Request a new link</Link></Button>
      </AuthLayout>
    )
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const pwErr = validatePassword(password)
    if (pwErr) { setError(pwErr); return }
    if (password !== confirm) { setError('Passwords don’t match.'); return }
    setBusy(true); setError(null)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) { setError(error.message); return }
    clearRecovery()
    toast.success('Password updated. You’re logged in.')
    navigate('/', { replace: true })
  }

  return (
    <AuthLayout title="Choose a new password" description={session.user.email ?? undefined}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <Alert variant="error">{error}</Alert>}
        <Field label="New password" htmlFor="password" hint="At least 8 characters, with letters and numbers.">
          <Input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Confirm new password" htmlFor="confirm">
          <Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <Button type="submit" className="w-full" disabled={busy}>{busy && <Spinner />} Update password</Button>
      </form>
    </AuthLayout>
  )
}
