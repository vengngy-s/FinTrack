import * as React from 'react'
import { Link } from 'react-router-dom'
import { useCategories } from '@/contexts/CategoriesContext'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, Input, Select, Switch } from '@/components/ui/input'
import { Alert, Spinner, Tabs } from '@/components/ui/misc'
import { PageHeader } from '@/components/common'
import { CategoryManager } from '@/components/CategoryManager'
import { MoneyInput } from '@/components/MoneyInput'
import { ThemeToggle } from '@/components/ThemeToggle'
import { InstallAppButton, InstallSteps } from '@/components/InstallApp'
import { useInstallPrompt } from '@/hooks/useInstallPrompt'
import { RemindersCard } from '@/features/RemindersCard'
import { useAuth } from '@/contexts/AuthContext'
import * as api from '@/lib/api'
import { formatDate, isValidISO, type DateFormat } from '@/lib/dates'
import { fromCents, parseMoneyInput, toCents } from '@/lib/money'
import { supabase } from '@/lib/supabase'
import { errorMessage } from '@/lib/utils'
import { validatePassword } from './auth/RegisterPage'

export default function SettingsPage() {
  const [catKind, setCatKind] = React.useState<'expense' | 'income'>('expense')
  return (
    <>
      <PageHeader title="Settings" description="Your profile, security and preferences. Currency is always USD." />
      <div className="grid gap-4 lg:grid-cols-2">
        <ProfileCard />
        <PasswordCard />
        <PreferencesCard />
        <AppearanceCard />
        <RemindersCard />
        <Card>
          <CardHeader>
            <CardTitle>Categories</CardTitle>
            <CardDescription>Categories used in past records can be deactivated but not deleted.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Tabs value={catKind} onChange={setCatKind} options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]} />
            <CategoryManager key={catKind} kind={catKind} />
          </CardContent>
        </Card>
        <DataCard />
        <DangerCard />
      </div>
    </>
  )
}

function ProfileCard() {
  const { profile, user, refreshProfile, dateFormat } = useAuth()
  const [name, setName] = React.useState(profile?.full_name ?? '')
  const [avatar, setAvatar] = React.useState(profile?.avatar_url ?? '')
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => { setName(profile?.full_name ?? ''); setAvatar(profile?.avatar_url ?? '') }, [profile])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return
    if (!name.trim()) { toast.error('Enter your full name.'); return }
    if (avatar && !/^https:\/\/\S+$/.test(avatar.trim())) { toast.error('Profile picture must be an https:// image link.'); return }
    setBusy(true)
    try {
      await api.updateProfile(user.id, { full_name: name.trim(), avatar_url: avatar.trim() || null })
      await supabase.auth.updateUser({ data: { full_name: name.trim() } })
      await refreshProfile()
      toast.success('Profile updated')
    } catch (err) { toast.error(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <Card>
      <CardHeader><CardTitle>Profile</CardTitle><CardDescription>Member since {formatDate((profile?.created_at ?? user?.created_at ?? '').slice(0, 10), dateFormat)}</CardDescription></CardHeader>
      <CardContent>
        <form onSubmit={save} className="space-y-4" noValidate>
          <Field label="Full Name" htmlFor="pf-name"><Input id="pf-name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Email" htmlFor="pf-email" hint="Your login email can’t be changed here."><Input id="pf-email" value={user?.email ?? ''} disabled /></Field>
          <Field label="Profile picture link (optional)" htmlFor="pf-avatar" hint="An https:// link to an image."><Input id="pf-avatar" value={avatar} onChange={(e) => setAvatar(e.target.value)} placeholder="https://…" /></Field>
          <Button type="submit" disabled={busy}>{busy && <Spinner />} Save profile</Button>
        </form>
      </CardContent>
    </Card>
  )
}

function PasswordCard() {
  const [pw, setPw] = React.useState('')
  const [confirm, setConfirm] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const err = validatePassword(pw)
    if (err) { setError(err); return }
    if (pw !== confirm) { setError('Passwords don’t match.'); return }
    setBusy(true); setError(null)
    const { error } = await supabase.auth.updateUser({ password: pw })
    setBusy(false)
    if (error) { setError(error.message); return }
    setPw(''); setConfirm('')
    toast.success('Password changed')
  }

  return (
    <Card>
      <CardHeader><CardTitle>Change password</CardTitle></CardHeader>
      <CardContent>
        <form onSubmit={save} className="space-y-4" noValidate>
          {error && <Alert variant="error">{error}</Alert>}
          <Field label="New password" htmlFor="pw-new" hint="At least 8 characters, with letters and numbers."><Input id="pw-new" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Field label="Confirm new password" htmlFor="pw-confirm"><Input id="pw-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
          <Button type="submit" disabled={busy}>{busy && <Spinner />} Change password</Button>
        </form>
      </CardContent>
    </Card>
  )
}

function PreferencesCard() {
  const { profile, user, refreshProfile } = useAuth()
  const [fmt, setFmt] = React.useState<DateFormat>(profile?.date_format ?? 'DD/MM/YYYY')
  const [overdraft, setOverdraft] = React.useState(profile?.allow_savings_overdraft ?? false)
  const [opening, setOpening] = React.useState(profile ? (toCents(profile.opening_balance) / 100).toFixed(2) : '0.00')
  const [openingDate, setOpeningDate] = React.useState(profile?.opening_balance_date ?? '')
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => {
    if (!profile) return
    setFmt(profile.date_format); setOverdraft(profile.allow_savings_overdraft)
    setOpening((toCents(profile.opening_balance) / 100).toFixed(2)); setOpeningDate(profile.opening_balance_date ?? '')
  }, [profile])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return
    const m = parseMoneyInput(opening, { allowEmpty: true, allowZero: true })
    if (!m.ok) { toast.error(`Opening balance: ${m.error}`); return }
    if (openingDate && !isValidISO(openingDate)) { toast.error('Choose a valid opening balance date.'); return }
    setBusy(true)
    try {
      await api.updateProfile(user.id, { date_format: fmt, allow_savings_overdraft: overdraft, opening_balance: fromCents(m.cents), opening_balance_date: openingDate || null })
      await refreshProfile()
      toast.success('Preferences saved')
    } catch (err) { toast.error(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <Card>
      <CardHeader><CardTitle>Preferences</CardTitle><CardDescription>All amounts are in USD. There is no currency conversion.</CardDescription></CardHeader>
      <CardContent>
        <form onSubmit={save} className="space-y-4" noValidate>
          <Field label="Date display format" htmlFor="pr-fmt">
            <Select id="pr-fmt" value={fmt} onChange={(e) => setFmt(e.target.value as DateFormat)}>
              <option value="DD/MM/YYYY">DD/MM/YYYY (31/12/2026)</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY (12/31/2026)</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD (2026-12-31)</option>
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Opening balance ($)" htmlFor="pr-open" hint="Cash you already had before your first record."><MoneyInput id="pr-open" value={opening} onChange={(e) => setOpening(e.target.value)} /></Field>
            <Field label="Opening balance date" htmlFor="pr-open-date"><Input id="pr-open-date" type="date" value={openingDate} onChange={(e) => setOpeningDate(e.target.value)} /></Field>
          </div>
          <label className="flex items-start gap-3 text-sm">
            <Switch checked={overdraft} onCheckedChange={setOverdraft} label="Allow savings overdraft" />
            <span><span className="font-medium">Allow savings overdraft</span><br /><span className="text-muted-foreground">Let withdrawals exceed your savings balance.</span></span>
          </label>
          <Button type="submit" disabled={busy}>{busy && <Spinner />} Save preferences</Button>
        </form>
      </CardContent>
    </Card>
  )
}

function AppearanceCard() {
  const { installed } = useInstallPrompt()
  return (
    <Card>
      <CardHeader><CardTitle>Appearance & app</CardTitle><CardDescription>Theme is saved on this device. System follows your phone or computer setting.</CardDescription></CardHeader>
      <CardContent className="space-y-5">
        <ThemeToggle showLabels className="flex w-full max-w-sm" />
        <div className="space-y-3 border-t pt-4">
          <p className="text-sm font-medium">Install on your phone</p>
          {installed ? <p className="text-sm text-muted-foreground">MyFinance is installed and running as an app on this device.</p> : (
            <>
              <InstallAppButton variant="default" />
              <InstallSteps />
            </>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function DataCard() {
  const { profile, dateFormat } = useAuth()
  const { expense, income } = useCategories()
  const [busy, setBusy] = React.useState(false)
  async function exportAll() {
    setBusy(true)
    try {
      const { runExport } = await import('@/features/exporters')
      const file = await runExport('full', { profile, expenseCats: expense, incomeCats: income, dateFormat })
      toast.success(`Downloaded ${file}`)
    } catch (e) { toast.error(errorMessage(e)) } finally { setBusy(false) }
  }
  return (
    <Card>
      <CardHeader><CardTitle>Your data</CardTitle><CardDescription>Download everything as one Excel file (Summary, Analytics, Expenses, Income, Savings, Budgets). The Supabase free plan has no automatic backups, so do this now and then.</CardDescription></CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button onClick={() => void exportAll()} disabled={busy}>{busy && <Spinner />} Export personal data</Button>
        <Button asChild variant="outline"><Link to="/budget#tab=defaults">Set default budgets</Link></Button>
      </CardContent>
    </Card>
  )
}

function DangerCard() {
  const { signOut } = useAuth()
  const [open, setOpen] = React.useState(false)
  const [typed, setTyped] = React.useState('')
  const [busy, setBusy] = React.useState(false)

  async function remove() {
    setBusy(true)
    try {
      await api.deleteMyAccount()
      await signOut()
      toast.success('Your account and all of its data were deleted.')
    } catch (e) { toast.error(errorMessage(e)); setBusy(false) }
  }

  return (
    <Card className="border-red-200">
      <CardHeader><CardTitle className="text-red-700">Delete account</CardTitle><CardDescription>Permanently deletes your login and every income, expense, savings, budget and import record.</CardDescription></CardHeader>
      <CardContent>
        <Button variant="destructive" onClick={() => setOpen(true)}>Delete my account</Button>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); setTyped('') }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete your account permanently?</DialogTitle>
              <DialogDescription>This can’t be undone. Export anything you want to keep first. Type <strong>DELETE</strong> to confirm.</DialogDescription>
            </DialogHeader>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="DELETE" aria-label="Type DELETE to confirm" />
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button variant="destructive" disabled={typed !== 'DELETE' || busy} onClick={() => void remove()}>{busy && <Spinner />} Delete everything</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  )
}
