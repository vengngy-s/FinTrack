// MyFinance — send-reminders (Supabase Edge Function)
//
// Called every 5 minutes by the database scheduler (see 003_schedule_reminders.sql).
// It asks the database which reminders are due, then sends a push notification
// to every device of those users.
//
// Actions (POST JSON body {"action": "..."}):
//   "run"         – send the reminders that are due now (default; used by the scheduler)
//   "public-key"  – return the public Web Push key the app needs to subscribe a device
//   "test"        – send a test notification to the signed-in caller's own devices
//
// "Enforce JWT verification" must be OFF for this function so the scheduler can call it.
// That is safe: "run" only sends reminders that are already due and claims them so they
// are never sent twice, and "test" checks the caller's login itself.
// The Web Push key pair is created on the first call and kept in public.push_config,
// which no app user can read. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided
// to Edge Functions automatically by Supabase.

import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2.49.1'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any
type WebPush = typeof webpush

export const MESSAGES: Record<string, { title: string; body: string }> = {
  morning: { title: 'Good morning ☀️', body: 'Bought breakfast or anything yet? Add it to MyFinance.' },
  afternoon: { title: 'Afternoon check-in', body: 'Record today’s lunch and other spending in MyFinance.' },
  evening: { title: 'End of the day', body: 'Add today’s expenses so your records stay complete.' },
  test: { title: 'MyFinance reminders are on ✅', body: 'This is a test. Your daily reminders will look like this.' },
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

export async function vapidKeys(db: Db, wp: WebPush): Promise<{ public_key: string; private_key: string }> {
  const first = await db.from('push_config').select('public_key, private_key').eq('id', 1).maybeSingle()
  if (first.error) throw first.error
  if (first.data) return first.data
  const k = wp.generateVAPIDKeys()
  const ins = await db.from('push_config').upsert({ id: 1, public_key: k.publicKey, private_key: k.privateKey }, { onConflict: 'id', ignoreDuplicates: true })
  if (ins.error) throw ins.error
  // Another run may have created the keys at the same moment: always use what is stored.
  const again = await db.from('push_config').select('public_key, private_key').eq('id', 1).single()
  if (again.error) throw again.error
  return again.data
}

interface Sub { id: string; user_id: string; endpoint: string; p256dh: string; auth: string; app_url: string | null; failure_count: number }

/** Sends one notification to each subscription; removes devices that no longer exist. */
export async function sendTo(db: Db, wp: WebPush, subs: Sub[], slot: string): Promise<{ sent: number; failed: number; removed: number }> {
  const msg = MESSAGES[slot] ?? MESSAGES.evening
  let sent = 0, failed = 0, removed = 0
  for (const s of subs) {
    const base = s.app_url ?? ''
    const payload = JSON.stringify({ ...msg, url: `${base}#/money-out?new=1`, tag: `myfinance-${slot}` })
    try {
      await wp.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 2 * 60 * 60, urgency: 'normal' })
      sent++
      await db.from('push_subscriptions').update({ last_success_at: new Date().toISOString(), failure_count: 0 }).eq('id', s.id)
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode
      if (status === 404 || status === 410 || s.failure_count + 1 >= 10) {
        await db.from('push_subscriptions').delete().eq('id', s.id) // the browser unsubscribed or keeps failing
        removed++
      } else {
        await db.from('push_subscriptions').update({ failure_count: s.failure_count + 1 }).eq('id', s.id)
      }
      failed++
    }
  }
  return { sent, failed, removed }
}

export async function handle(req: Request, db: Db, wp: WebPush, subject: string): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {}
    const action: string = body.action ?? new URL(req.url).searchParams.get('action') ?? 'run'
    const keys = await vapidKeys(db, wp)
    wp.setVapidDetails(subject, keys.public_key, keys.private_key)

    if (action === 'public-key') return json({ publicKey: keys.public_key })

    if (action === 'test') {
      const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
      const { data, error } = await db.auth.getUser(token)
      if (error || !data?.user) return json({ error: 'Please log in again.' }, 401)
      const subs = await db.from('push_subscriptions').select('*').eq('user_id', data.user.id)
      if (subs.error) throw subs.error
      if (!subs.data.length) return json({ error: 'This account has no device with reminders turned on.' }, 400)
      return json(await sendTo(db, wp, subs.data, 'test'))
    }

    // "run": claim what is due, then send.
    const due = await db.rpc('claim_due_reminders')
    if (due.error) throw due.error
    const rows = due.data as { user_id: string; slot: string }[]
    if (!rows.length) return json({ due: 0, sent: 0 })
    const subs = await db.from('push_subscriptions').select('*').in('user_id', [...new Set(rows.map((r) => r.user_id))])
    if (subs.error) throw subs.error
    let sent = 0, failed = 0, removed = 0
    for (const r of rows) {
      const res = await sendTo(db, wp, subs.data.filter((s: Sub) => s.user_id === r.user_id), r.slot)
      sent += res.sent; failed += res.failed; removed += res.removed
    }
    return json({ due: rows.length, sent, failed, removed })
  } catch (e) {
    console.error(e)
    return json({ error: (e as Error).message ?? 'Unexpected error' }, 500)
  }
}

// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno
if (D?.serve) {
  const db = createClient(D.env.get('SUPABASE_URL'), D.env.get('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
  const subject = D.env.get('VAPID_SUBJECT') ?? 'https://github.com/vengngy-s/FinTrack'
  D.serve((req: Request) => handle(req, db, webpush, subject))
}
