// Added to the app's service worker: shows reminder notifications and opens the app when tapped.
self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch (e) { data = { body: event.data && event.data.text() } }
  const title = data.title || 'MyFinance'
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || 'Time to record your expenses.',
    icon: 'pwa-192x192.png',
    badge: 'pwa-192x192.png',
    tag: data.tag || 'myfinance-reminder',
    renotify: true,
    data: { url: data.url || self.registration.scope + '#/money-out?new=1' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || self.registration.scope
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) {
        await w.focus()
        if ('navigate' in w) await w.navigate(url)
        return
      }
    }
    await self.clients.openWindow(url)
  })())
})
