'use client'

import { useEffect, useState } from 'react'
import { Bell, BellOff, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  VAPID_PUBLIC_KEY,
  getExistingSubscription,
  isIos,
  isLineInAppBrowser,
  isPushSupported,
  isStandalone,
  saveSubscription,
  subscribeThisDevice,
  unsubscribeThisDevice,
} from '@/lib/push-client'

// トップ画面の「新しい予定を通知で受け取る」。
// iPhone はホーム画面に追加したアプリからでないと通知を使えないので、その案内を出す。

type State =
  | 'hidden'
  | 'line' // LINE のアプリ内ブラウザ
  | 'ios-install' // iPhone の Safari（ホーム画面に追加が必要）
  | 'default' // まだ通知をオンにしていない
  | 'denied' // 通知を拒否している
  | 'subscribed' // 通知オン

const DISMISS_KEY = 'push-opt-in-dismissed'

export default function PushOptIn() {
  const [state, setState] = useState<State>('hidden')
  // × で案内を閉じたか。閉じた後も、通知をオンにする入口は小さい1行で残す
  const [dismissed, setDismissed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!VAPID_PUBLIC_KEY) return

    const wasDismissed = localStorage.getItem(DISMISS_KEY) === '1'
    setDismissed(wasDismissed)
    // LINE と iPhone の Safari への案内は、閉じたらもう出さない
    const showGuide = (next: State) => setState(wasDismissed ? 'hidden' : next)

    if (isLineInAppBrowser()) return showGuide('line')
    if (isIos() && !isStandalone()) return showGuide('ios-install')
    if (!isPushSupported()) return

    if (Notification.permission === 'denied') return setState('denied')

    getExistingSubscription()
      .then(async (subscription) => {
        if (subscription && Notification.permission === 'granted') {
          setState('subscribed')
          // 別の人がこの端末でログインし直したときなどのために、いまの人の端末として保存し直す
          saveSubscription(subscription).catch(() => {})
        } else {
          setState('default')
        }
      })
      .catch(() => setState('default'))
  }, [])

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, '1')
    setDismissed(true)
    if (state === 'line' || state === 'ios-install') setState('hidden')
  }

  const handleSubscribe = async () => {
    setBusy(true)
    setMessage(null)
    try {
      const ok = await subscribeThisDevice()
      if (ok) {
        localStorage.removeItem(DISMISS_KEY)
        setDismissed(false)
        setState('subscribed')
        setMessage('通知をオンにしました')
      } else {
        setState(Notification.permission === 'denied' ? 'denied' : 'default')
      }
    } catch (error: any) {
      setMessage(error?.message || '通知をオンにできませんでした')
    } finally {
      setBusy(false)
    }
  }

  const handleUnsubscribe = async () => {
    setBusy(true)
    setMessage(null)
    try {
      await unsubscribeThisDevice()
      setState('default')
      setMessage('通知をオフにしました')
    } catch (error: any) {
      setMessage(error?.message || '通知をオフにできませんでした')
    } finally {
      setBusy(false)
    }
  }

  const handleTest = async () => {
    setBusy(true)
    setMessage(null)
    try {
      const res = await fetch('/api/push/test', { method: 'POST' })
      const result = await res.json().catch(() => ({}))
      setMessage(res.ok ? 'テスト通知を送りました' : result.error || 'テスト通知を送れませんでした')
    } catch {
      setMessage('テスト通知を送れませんでした')
    } finally {
      setBusy(false)
    }
  }

  if (state === 'hidden') return null

  if (state === 'subscribed') {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600">
        <span className="flex items-center gap-1">
          <Bell className="h-4 w-4 text-blue-600" />
          新しい予定の通知：オン
        </span>
        <button type="button" onClick={handleTest} disabled={busy} className="text-blue-600 underline-offset-2 hover:underline disabled:opacity-50">
          テスト通知
        </button>
        <button type="button" onClick={handleUnsubscribe} disabled={busy} className="text-gray-500 underline-offset-2 hover:underline disabled:opacity-50">
          オフにする
        </button>
        {message && <span className="text-gray-500">{message}</span>}
      </div>
    )
  }

  // 閉じた後は、カードの代わりに小さい1行だけ出す
  if (dismissed && (state === 'default' || state === 'denied')) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600">
        <span className="flex items-center gap-1">
          <BellOff className="h-4 w-4 text-gray-400" />
          {state === 'default' ? '新しい予定の通知：オフ' : '新しい予定の通知：ブロック中（端末の設定で許可してください）'}
        </span>
        {state === 'default' && (
          <button type="button" onClick={handleSubscribe} disabled={busy} className="text-blue-600 underline-offset-2 hover:underline disabled:opacity-50">
            {busy ? '設定中...' : 'オンにする'}
          </button>
        )}
        {message && <span className="text-gray-500">{message}</span>}
      </div>
    )
  }

  return (
    <div className="relative rounded-lg border border-blue-200 bg-blue-50 p-4 pr-10 text-sm text-gray-800">
      <button
        type="button"
        onClick={dismiss}
        aria-label="閉じる"
        className="absolute right-2 top-2 rounded p-1 text-gray-400 hover:bg-blue-100 hover:text-gray-600"
      >
        <X className="h-4 w-4" />
      </button>

      {state === 'default' && (
        <div className="space-y-3">
          <p className="flex items-center gap-2 font-medium">
            <Bell className="h-4 w-4 text-blue-600" />
            新しい予定が入ったら、通知でお知らせします
          </p>
          <Button size="sm" onClick={handleSubscribe} disabled={busy} className="gap-2 transition-all active:scale-95">
            <Bell className="h-4 w-4" />
            {busy ? '設定中...' : '通知を受け取る'}
          </Button>
        </div>
      )}

      {state === 'denied' && (
        <p className="flex items-start gap-2">
          <BellOff className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" />
          <span>
            通知がブロックされています。受け取るには、端末やブラウザの設定でこのサイトの通知を「許可」にしてください。
          </span>
        </p>
      )}

      {state === 'ios-install' && (
        <div className="space-y-1">
          <p className="flex items-center gap-2 font-medium">
            <Bell className="h-4 w-4 text-blue-600" />
            iPhoneで新しい予定の通知を受け取るには
          </p>
          <p>
            Safari の共有ボタン（□に↑）→「ホーム画面に追加」でアプリとして追加し、ホーム画面のアイコンから開いてください。
          </p>
        </div>
      )}

      {state === 'line' && (
        <div className="space-y-1">
          <p className="flex items-center gap-2 font-medium">
            <Bell className="h-4 w-4 text-blue-600" />
            通知を受け取るには
          </p>
          <p>
            LINE の中では通知を使えません。右上のメニューから「ブラウザで開く」を選んで、Safari や Chrome で開いてください。
          </p>
        </div>
      )}

      {message && <p className="mt-2 text-gray-600">{message}</p>}
    </div>
  )
}
