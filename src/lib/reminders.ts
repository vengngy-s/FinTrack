import { supabase, appBaseUrl } from './supabase'
import { isIOS, isStandalone } from '@/hooks/useInstallPrompt'

export interface ReminderSettings {
  enabled: boolean
  timezone: string
  morning_on: boolean
  morning_time: string // "HH:MM:SS"
  afternoon_on: boolean
  afternoon_time: string
  evening_on: boolean
  evening_time: string
  skip_if_entered: boolean
}

const COLS = 'enabled, timezone, morning_on, morning_time, afternoon_on, afternoon_time, evening_on, evening_time, skip_if_entered'

export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Phnom_Penh'

/** The user's settings, created with the defaults (8:00 · 12:30 · 20:00) the first time. */
export async function getReminderSettings(): Promise<ReminderSettings> {
  const first = await supabase.from('reminder_settings').select(COLS).maybeSingle()
  if (first.error) throw first.error
  if (first.data) return first.data as ReminderSettings
  const ins = await supabase.from('reminder_settings').insert({ timezone: deviceTimeZone() }).select(COLS).single()
  if (ins.error) throw ins.error
  return ins.data as ReminderSettings
}

export async function saveReminderSettings(userId: string, s: Partial<ReminderSettings>) {
  const { error } = await supabase.from('reminder_settings').update(s).eq('user_id', userId)
  if (error) throw error
}

export type DeviceState = 'unsupported' | 'ios-install-first' | 'blocked' | 'off' | 'on' | 'disconnected'

export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

export async function deviceState(): Promise<DeviceState> {
  if (isIOS() && !isStandalone()) return 'ios-install-first'
  if (!pushSupported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return 'off'
  // The browser still has a registration, but the server removed it (expired or rejected by the push service).
  const { data } = await supabase.from('push_subscriptions').select('id').eq('endpoint', sub.endpoint).maybeSingle()
  return data ? 'on' : 'disconnected'
}

/** Throw away this browser's old registration and make a fresh one. */
export async function reconnectThisDevice(userId: string): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (sub) await sub.unsubscribe()
  await enableOnThisDevice(userId)
}

function keyToBytes(base64url: string): Uint8Array {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4)
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function publicKey(): Promise<string> {
  const { data, error } = await supabase.functions.invoke('send-reminders', { body: { action: 'public-key' } })
  if (error || !data?.publicKey) throw new Error('The reminder service isn’t set up yet (the send-reminders function). See README step “Reminders”.')
  return data.publicKey as string
}

function deviceLabel(): string {
  const ua = navigator.userAgent
  const os = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Device'
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser'
  return `${os} · ${br}`
}

/** Ask permission, subscribe this browser, and save it for the signed-in user. */
export async function enableOnThisDevice(userId: string): Promise<void> {
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error(perm === 'denied'
    ? 'Notifications are blocked for this site. Allow them in your browser or phone settings, then try again.'
    : 'Notifications were not allowed.')
  const key = await publicKey()
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(key) as BufferSource })
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
  const row = { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, app_url: appBaseUrl(), device_label: deviceLabel() }
  const existing = await supabase.from('push_subscriptions').select('id').eq('endpoint', j.endpoint).maybeSingle()
  const res = existing.data
    ? await supabase.from('push_subscriptions').update(row).eq('id', existing.data.id)
    : await supabase.from('push_subscriptions').insert(row)
  if (res.error) {
    if (res.error.code === '23505') {
      // This browser was linked to another account: give it a fresh address for this one.
      await sub.unsubscribe()
      return enableOnThisDevice(userId)
    }
    throw res.error
  }
  await saveReminderSettings(userId, { enabled: true, timezone: deviceTimeZone() })
}

export async function disableOnThisDevice(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe()
}

export async function listDevices(): Promise<{ id: string; device_label: string | null; created_at: string; last_success_at: string | null; endpoint: string }[]> {
  const { data, error } = await supabase.from('push_subscriptions').select('id, device_label, created_at, last_success_at, endpoint').order('created_at')
  if (error) throw error
  return data
}

export async function removeDevice(id: string) {
  const { error } = await supabase.from('push_subscriptions').delete().eq('id', id)
  if (error) throw error
}

export async function sendTestNotification(): Promise<number> {
  const { data, error } = await supabase.functions.invoke('send-reminders', { body: { action: 'test' } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const msg = ctx ? await ctx.json().then((j) => j.error).catch(() => null) : null
    throw new Error(msg ?? 'Couldn’t send the test notification. Is the send-reminders function set up?')
  }
  return (data?.sent as number) ?? 0
}
