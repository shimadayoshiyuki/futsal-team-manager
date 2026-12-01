// Service Worker：プッシュ通知を受け取って表示する。
// オフライン用のキャッシュはしない（出欠が古いまま表示されるのを避けるため）。

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' }
  }

  const title = data.title || 'フットサルチーム管理'
  const options = {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    tag: data.tag || undefined,
    data: { url: data.url || '/' },
  }

  event.waitUntil(
    (async () => {
      // iPhone は通知を出さないプッシュを禁止しているので、必ず先に通知を出す
      await self.registration.showNotification(title, options)

      // アイコンの数字（対応している端末だけ。失敗しても通知には影響させない）
      try {
        const count = data.badgeCount
        if (typeof count === 'number' && self.navigator && 'setAppBadge' in self.navigator) {
          if (count > 0) {
            await self.navigator.setAppBadge(count)
          } else {
            await self.navigator.clearAppBadge()
          }
        }
      } catch (e) {
        // 無視
      }
    })()
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  let target = '/'
  try {
    const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin)
    // 自分のサイト以外には飛ばさない
    if (url.origin === self.location.origin) target = url.href
  } catch (e) {
    // 無視
  }

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
          await client.focus()
          if ('navigate' in client) {
            try {
              await client.navigate(target)
            } catch (e) {
              // 無視
            }
          }
          return
        }
      }
      await self.clients.openWindow(target)
    })()
  )
})
