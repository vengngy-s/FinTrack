import * as React from 'react'
import { toast } from 'sonner'
import { Bell, BellOff, Send, Smartphone, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input, Select, Switch } from '@/components/ui/input'
import { Alert, Badge, Spinner } from '@/components/ui/misc'
import { InstallAppButton } from '@/components/InstallApp'
import { useConfirm } from '@/components/common'
import { useAuth } from '@/contexts/AuthContext'
import { formatDate } from '@/lib/dates'
import * as rem from '@/lib/reminders'
import { errorMessage } from '@/lib/utils'

const SLOTS = [
  { key: 'morning', label: 'Morning' },
  { key: 'afternoon', label: 'Afternoon' },
  { key: 'evening', label: 'Evening' },
] as const

const hhmm = (t: string) => t.slice(0, 5)

export function RemindersCard() {
  const { user, dateFormat } = useAuth()
  const confirm = useConfirm()
  const [settings, setSettings] = React.useState<rem.ReminderSettings | null>(null)
  const [saved, setSaved] = React.useState<string>('')
  const [device, setDevice] = React.useState<rem.DeviceState | null>(null)
  const [devices, setDevices] = React.useState<Awaited<ReturnType<typeof rem.listDevices>>>([])
  const [busy, setBusy] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [thisEndpoint, setThisEndpoint] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    try {
      const [s, d, list] = await Promise.all([rem.getReminderSettings(), rem.deviceState(), rem.listDevices()])
      const norm = { ...s, morning_time: hhmm(s.morning_time), afternoon_time: hhmm(s.afternoon_time), evening_time: hhmm(s.evening_time) }
      setSettings(norm); setSaved(JSON.stringify(norm)); setDevice(d); setDevices(list); setError(null)
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined
      setThisEndpoint((await reg?.pushManager?.getSubscription())?.endpoint ?? null)
    } catch (e) { setError(errorMessage(e)) }
  }, [])
  React.useEffect(() => { void load() }, [load])

  const zones = React.useMemo(() => {
    const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? []
    return settings && !list.includes(settings.timezone) ? [settings.timezone, ...list] : list
  }, [settings])

  async function run(label: string, fn: () => Promise<unknown>, ok?: string) {
    setBusy(label); setError(null)
    try { await fn(); if (ok) toast.success(ok); await load() } catch (e) { setError(errorMessage(e)) } finally { setBusy(null) }
  }

  if (error && !settings) return <Card><CardHeader><CardTitle>Daily reminders</CardTitle></CardHeader><CardContent><Alert variant="error">{error}</Alert></CardContent></Card>
  if (!settings || !device) return <Card><CardHeader><CardTitle>Daily reminders</CardTitle></CardHeader><CardContent><Spinner /></CardContent></Card>

  const changed = JSON.stringify(settings) !== saved
  const orderOk = settings.morning_time < settings.afternoon_time && settings.afternoon_time < settings.evening_time
  const set = (patch: Partial<rem.ReminderSettings>) => setSettings({ ...settings, ...patch })

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Bell className="h-4 w-4 text-primary" /> Daily reminders</CardTitle>
        <CardDescription>Get a notification to record your expenses in the morning, afternoon and evening.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {error && <Alert variant="error">{error}</Alert>}

        {/* This device */}
        <div className="rounded-lg border p-4">
          <p className="mb-2 flex items-center gap-2 text-sm font-medium"><Smartphone className="h-4 w-4" /> This device</p>
          {device === 'ios-install-first' && (
            <div className="space-y-3">
              <Alert variant="info">On iPhone and iPad, notifications only work in the installed app: in Safari tap <strong>Share → Add to Home Screen</strong>, open MyFinance from the Home Screen, then come back here.</Alert>
              <InstallAppButton />
            </div>
          )}
          {device === 'unsupported' && <Alert variant="warning">This browser can’t show notifications. Use Chrome or Edge, or the installed app.</Alert>}
          {device === 'blocked' && <Alert variant="warning">Notifications are blocked for this site. Allow them in your browser or phone settings (Site settings → Notifications), then reload this page.</Alert>}
          {device === 'disconnected' && (
            <div className="space-y-3">
              <Alert variant="warning">Reminders stopped reaching this device: its notification registration expired (this can happen after reinstalling the app or clearing browser data). Tap Reconnect to fix it.</Alert>
              <Button disabled={!!busy} onClick={() => void run('re', () => rem.reconnectThisDevice(user!.id), 'Device reconnected. Try “Send test”.')}>
                {busy === 're' ? <Spinner /> : <Bell />} Reconnect this device
              </Button>
            </div>
          )}
          {device === 'off' && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm text-muted-foreground">Reminders are off on this device.</span>
              <Button disabled={!!busy} onClick={() => void run('on', () => rem.enableOnThisDevice(user!.id), 'Reminders turned on for this device')}>
                {busy === 'on' ? <Spinner /> : <Bell />} Turn on reminders
              </Button>
            </div>
          )}
          {device === 'on' && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="flex items-center gap-2 text-sm"><Badge variant="green">On</Badge> This device will get your reminders.</span>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" disabled={!!busy} onClick={() => void run('test', async () => { const n = await rem.sendTestNotification(); toast.success(`Test sent to ${n} device${n === 1 ? '' : 's'}. It should appear in a few seconds.`) })}>
                  {busy === 'test' ? <Spinner /> : <Send />} Send test
                </Button>
                <Button variant="ghost" disabled={!!busy} onClick={() => void run('off', () => rem.disableOnThisDevice(), 'Reminders turned off for this device')}>
                  {busy === 'off' ? <Spinner /> : <BellOff />} Turn off here
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Schedule */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">Schedule <span className="font-normal text-muted-foreground">(all your devices)</span></p>
            <label className="flex items-center gap-2 text-sm"><Switch checked={settings.enabled} onCheckedChange={(v) => set({ enabled: v })} label="Reminders on" /> {settings.enabled ? 'On' : 'Paused'}</label>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {SLOTS.map(({ key, label }) => {
              const on = settings[`${key}_on`]
              return (
                <div key={key} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                  <label className="flex items-center gap-2 text-sm font-medium"><Switch checked={on} onCheckedChange={(v) => set({ [`${key}_on`]: v } as Partial<rem.ReminderSettings>)} label={`${label} reminder`} />{label}</label>
                  <Input type="time" aria-label={`${label} time`} className="w-[110px]" disabled={!on} value={settings[`${key}_time`]}
                    onChange={(e) => e.target.value && set({ [`${key}_time`]: e.target.value } as Partial<rem.ReminderSettings>)} />
                </div>
              )
            })}
          </div>
          {!orderOk && <p className="text-xs text-destructive">Times must go in order: morning before afternoon before evening.</p>}
          <label className="flex items-start gap-3 text-sm">
            <Switch checked={settings.skip_if_entered} onCheckedChange={(v) => set({ skip_if_entered: v })} label="Skip when already entered" />
            <span><span className="font-medium">Skip if I’ve already entered expenses</span><br /><span className="text-muted-foreground">No reminder when you recorded an expense since the previous reminder.</span></span>
          </label>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <span className="text-sm text-muted-foreground">Time zone</span>
            {zones.length ? (
              <Select aria-label="Time zone" className="sm:w-[260px]" value={settings.timezone} onChange={(e) => set({ timezone: e.target.value })}>
                {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
              </Select>
            ) : <span className="text-sm">{settings.timezone}</span>}
            {settings.timezone !== rem.deviceTimeZone() && <Button variant="link" size="sm" onClick={() => set({ timezone: rem.deviceTimeZone() })}>Use this device’s ({rem.deviceTimeZone()})</Button>}
          </div>
          <Button disabled={!changed || !orderOk || !!busy} onClick={() => void run('save', () => {
            // A reminder whose time (or switch) changed may fire again today at its new time.
            const before = JSON.parse(saved) as rem.ReminderSettings
            const reset: Record<string, null> = {}
            for (const { key } of SLOTS) {
              if (before[`${key}_time`] !== settings[`${key}_time`] || before[`${key}_on`] !== settings[`${key}_on`]) reset[`last_${key}_date`] = null
            }
            return rem.saveReminderSettings(user!.id, { ...settings, ...reset } as Partial<rem.ReminderSettings>)
          }, 'Reminder schedule saved')}>
            {busy === 'save' && <Spinner />} Save schedule
          </Button>
        </div>

        {/* Devices */}
        {devices.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-medium">Devices with reminders</p>
            <ul className="divide-y rounded-lg border">
              {devices.map((d) => (
                <li key={d.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <Smartphone className="h-4 w-4 text-muted-foreground" />
                  <span className="flex-1">
                    {d.device_label ?? 'Device'} {d.endpoint === thisEndpoint && <Badge variant="green" className="ml-1">This device</Badge>}
                    <span className="block text-xs text-muted-foreground">Added {formatDate(d.created_at.slice(0, 10), dateFormat)}{d.last_success_at ? ` · last reminder ${formatDate(d.last_success_at.slice(0, 10), dateFormat)}` : ''}</span>
                  </span>
                  <Button variant="ghost" size="icon" aria-label="Remove device" onClick={async () => {
                    if (await confirm({ title: 'Stop reminders on this device?', description: d.device_label ?? undefined, confirmText: 'Remove', destructive: true }))
                      void run('rm', () => (d.endpoint === thisEndpoint ? rem.disableOnThisDevice() : rem.removeDevice(d.id)), 'Device removed')
                  }}><Trash2 className="text-red-600" /></Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
