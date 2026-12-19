import * as React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { MailCheck } from 'lucide-react'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { Alert, Spinner } from '@/components/ui/misc'
import { appBaseUrl, supabase } from '@/lib/supabase'
import { authErrorMessage } from '@/lib/utils'

type Errors = Partial<Record<'fullName' | 'email' | 'password' | 'confirm', string>>

export function validatePassword(pw: string): string | null {
  if (pw.length < 8) return 'Use at least 8 characters.'
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Use both letters and numbers.'
  return null
}

export default function RegisterPage() {
  const navigate = useNavigate()
  const [form, setForm] = React.useState({ fullName: '', email: '', password: '', confirm: '' })
  const [errors, setErrors] = React.useState<Errors>({})
  const [busy, setBusy] = React.useState(false)
  const [serverError, setServerError] = React.useState<string | null>(null)
  const [sentTo, setSentTo] = React.useState<string | null>(null)
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value })

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const errs: Errors = {}
    if (!form.fullName.trim()) errs.fullName = 'Enter your full name.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = 'Enter a valid email address.'
    const pwErr = validatePassword(form.password)
    if (pwErr) errs.password = pwErr
    if (form.confirm !== form.password) errs.confirm = 'Passwords don’t match.'
    setErrors(errs)
    setServerError(null)
    if (Object.keys(errs).length) return

    setBusy(true)
    const { data, error } = await supabase.auth.signUp({
      email: form.email.trim(),
      password: form.password,
      options: { data: { full_name: form.fullName.trim() }, emailRedirectTo: appBaseUrl() },
    })
    setBusy(false)
    if (error) { setServerError(authErrorMessage(error.message)); return }
    if (data.session) navigate('/', { replace: true })
    else setSentTo(form.email.trim())
  }

  if (sentTo) {
    return (
      <AuthLayout title="Check your email" footer={<Link to="/login" className="font-medium text-primary hover:underline">Back to log in</Link>}>
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="rounded-full bg-secondary p-3"><MailCheck className="h-6 w-6 text-primary" /></div>
          <p className="text-sm">We sent a confirmation link to <strong>{sentTo}</strong>. Open it to activate your account, then log in.</p>
          <p className="text-xs text-muted-foreground">Can’t find it? Check your spam folder.</p>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Create your account"
      description="Your own private space for income, expenses and savings."
      footer={<>Already have an account? <Link to="/login" className="font-medium text-primary hover:underline">Log in</Link></>}
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {serverError && <Alert variant="error">{serverError}</Alert>}
        <Field label="Full Name" htmlFor="fullName" error={errors.fullName}>
          <Input id="fullName" autoComplete="name" value={form.fullName} onChange={set('fullName')} aria-invalid={!!errors.fullName} />
        </Field>
        <Field label="Email Address" htmlFor="email" error={errors.email}>
          <Input id="email" type="email" autoComplete="email" value={form.email} onChange={set('email')} aria-invalid={!!errors.email} />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password} hint="At least 8 characters, with letters and numbers.">
          <Input id="password" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} aria-invalid={!!errors.password} />
        </Field>
        <Field label="Confirm Password" htmlFor="confirm" error={errors.confirm}>
          <Input id="confirm" type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} aria-invalid={!!errors.confirm} />
        </Field>
        <Button type="submit" className="w-full" disabled={busy}>{busy && <Spinner />} Create account</Button>
      </form>
    </AuthLayout>
  )
}
