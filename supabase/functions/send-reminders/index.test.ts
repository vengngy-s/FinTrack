import { describe, expect, it, vi } from 'vitest'
import crypto from 'node:crypto'
import webpush from 'web-push'
import { handle, MESSAGES } from './index'

// A small in-memory stand-in for the Supabase client calls the function makes.
function fakeDb(init: { subs: Record<string, unknown>[]; due: { user_id: string; slot: string }[]; users?: Record<string, string> }) {
  const tables: Record<string, Record<string, unknown>[]> = { push_config: [], push_subscriptions: init.subs.map((s) => ({ failure_count: 0, ...s })) }
  const q = (table: string) => {
    let rows = () => tables[table]
    const filters: ((r: Record<string, unknown>) => boolean)[] = []
    let op: 'select' | 'update' | 'delete' = 'select'
    let patch: Record<string, unknown> = {}
    const apply = () => {
      const hit = rows().filter((r) => filters.every((f) => f(r)))
      if (op === 'update') hit.forEach((r) => Object.assign(r, patch))
      if (op === 'delete') tables[table] = tables[table].filter((r) => !hit.includes(r))
      return { data: hit.map((r) => ({ ...r })), error: null }
    }
    const b: Record<string, unknown> = {
      select: () => b,
      eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return b },
      in: (k: string, vs: unknown[]) => { filters.push((r) => vs.includes(r[k])); return b },
      update: (p: Record<string, unknown>) => { op = 'update'; patch = p; return b },
      delete: () => { op = 'delete'; return b },
      upsert: (row: Record<string, unknown>) => { if (!tables[table].length) tables[table].push(row); return Promise.resolve({ error: null }) },
      maybeSingle: () => Promise.resolve({ data: apply().data[0] ?? null, error: null }),
      single: () => Promise.resolve({ data: apply().data[0], error: null }),
      then: (res: (v: unknown) => void) => res(apply()),
    }
    void rows
    return b
  }
  return {
    tables,
    from: q,
    rpc: vi.fn(async () => ({ data: init.due.splice(0), error: null })), // claimed once, like the real function
    auth: { getUser: async (t: string) => (init.users?.[t] ? { data: { user: { id: init.users[t] } }, error: null } : { data: null, error: new Error('bad') }) },
  }
}

function realSubscription(id: string, user: string) {
  const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys()
  return { id, user_id: user, endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, p256dh: ecdh.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url'), app_url: 'https://vengngy-s.github.io/FinTrack/' }
}

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('https://x.supabase.co/functions/v1/send-reminders', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...headers } })

describe('send-reminders function', () => {
  it('creates the key pair once and returns only the public key', async () => {
    const db = fakeDb({ subs: [], due: [] })
    const wp = { ...webpush, sendNotification: vi.fn() }
    const a = await (await handle(post({ action: 'public-key' }), db, wp as never, 'https://example.com')).json()
    const b = await (await handle(post({ action: 'public-key' }), db, wp as never, 'https://example.com')).json()
    expect(a.publicKey).toMatch(/^[A-Za-z0-9_-]{87}$/)
    expect(b.publicKey).toBe(a.publicKey)
    expect(JSON.stringify(a)).not.toContain(db.tables.push_config[0].private_key as string)
  })

  it('sends due reminders to every device of each user, with the right text and link', async () => {
    const db = fakeDb({ subs: [realSubscription('s1', 'A'), realSubscription('s2', 'A'), realSubscription('s3', 'B')], due: [{ user_id: 'A', slot: 'morning' }] })
    const calls: { endpoint: string; payload: Record<string, string> }[] = []
    const wp = { ...webpush, sendNotification: vi.fn(async (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string, opts: Record<string, unknown>) => {
      // Encrypt for real to prove the keys and payload are valid Web Push input.
      const req = webpush.generateRequestDetails(sub, payload, opts)
      expect(req.headers['Content-Encoding']).toBe('aes128gcm')
      expect(req.headers.Urgency).toBe('high') // delivered at once, even when the phone is idle
      expect(String(req.headers.Authorization)).toMatch(/^vapid t=/)
      calls.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) })
      return { statusCode: 201 }
    }) }
    const res = await (await handle(post({ action: 'run' }), db, wp as never, 'https://example.com')).json()
    expect(res).toEqual({ due: 1, sent: 2, failed: 0, removed: 0 })
    expect(calls.map((c) => c.endpoint.slice(-2))).toEqual(['s1', 's2'])
    expect(calls[0].payload).toMatchObject({ title: MESSAGES.morning.title, url: 'https://vengngy-s.github.io/FinTrack/#/money-out?new=1', tag: 'myfinance-morning' })
    // second run: nothing left to send
    expect(await (await handle(post({}), db, wp as never, 'https://example.com')).json()).toEqual({ due: 0, sent: 0 })
  })

  it('removes devices the browser has unsubscribed', async () => {
    const db = fakeDb({ subs: [realSubscription('gone', 'A'), realSubscription('ok', 'A')], due: [{ user_id: 'A', slot: 'evening' }] })
    const wp = { ...webpush, sendNotification: vi.fn(async (sub: { endpoint: string }) => {
      if (sub.endpoint.endsWith('gone')) throw Object.assign(new Error('Gone'), { statusCode: 410 })
      return { statusCode: 201 }
    }) }
    const res = await (await handle(post({}), db, wp as never, 'https://example.com')).json()
    expect(res).toEqual({ due: 1, sent: 1, failed: 1, removed: 1 })
    expect(db.tables.push_subscriptions.map((s) => s.id)).toEqual(['ok'])
  })

  it('test notifications need a valid login and go only to the caller', async () => {
    const db = fakeDb({ subs: [realSubscription('a1', 'A'), realSubscription('b1', 'B')], due: [], users: { 'token-a': 'A' } })
    const sent: string[] = []
    const wp = { ...webpush, sendNotification: vi.fn(async (sub: { endpoint: string }) => { sent.push(sub.endpoint.slice(-2)); return {} }) }
    expect((await handle(post({ action: 'test' }), db, wp as never, 'https://example.com')).status).toBe(401)
    const ok = await handle(post({ action: 'test' }, { Authorization: 'Bearer token-a' }), db, wp as never, 'https://example.com')
    expect(await ok.json()).toEqual({ sent: 1, failed: 0, removed: 0 })
    expect(sent).toEqual(['a1'])
  })
})
