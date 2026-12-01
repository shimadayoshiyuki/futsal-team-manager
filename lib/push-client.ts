// ブラウザ側のプッシュ通知の処理（通知オン・オフ）

export const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ''

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

export function isIos(): boolean {
  const ua = navigator.userAgent
  // iPad の Safari は Mac と名乗るので、タッチの有無で見分ける
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

// LINE のアプリ内ブラウザ（通知が使えない）
export function isLineInAppBrowser(): boolean {
  return /\bLine\//i.test(navigator.userAgent)
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

// Service Worker の準備ができるのを待つ（登録に失敗していると永遠に待つので時間で区切る）
async function getRegistration(timeoutMs = 10_000): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  return await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Service Worker の準備ができませんでした')), timeoutMs)
    ),
  ])
}

export async function getExistingSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null
  const registration = await navigator.serviceWorker.getRegistration('/')
  return (await registration?.pushManager.getSubscription()) ?? null
}

async function postJson(url: string, method: 'POST' | 'DELETE', body: unknown) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(result.error || 'エラーが発生しました')
  return result
}

// サーバーに「この端末はいまログインしている人のもの」と保存する
export async function saveSubscription(subscription: PushSubscription) {
  await postJson('/api/push/subscribe', 'POST', { subscription: subscription.toJSON() })
}

// 通知の許可を求めて、この端末を登録する。許可されなかったら false
export async function subscribeThisDevice(): Promise<boolean> {
  if (!VAPID_PUBLIC_KEY) throw new Error('通知の設定がまだされていません')

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return false

  const registration = await getRegistration()
  let subscription = await registration.pushManager.getSubscription()
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    })
  }
  await saveSubscription(subscription)
  return true
}

// この端末の通知をやめる（サーバーの宛先を消してから、ブラウザの登録も外す）
export async function unsubscribeThisDevice() {
  const subscription = await getExistingSubscription()
  if (!subscription) return
  try {
    await postJson('/api/push/subscribe', 'DELETE', { endpoint: subscription.endpoint })
  } finally {
    await subscription.unsubscribe()
  }
}
