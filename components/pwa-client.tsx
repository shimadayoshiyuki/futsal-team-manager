'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

// 全ページ共通：Service Worker の登録と、アプリのアイコンの数字の更新。
// 数字は「今日以降の予定のうち、出欠をまだ入れていない数」。
// アプリを開いたとき・画面に戻ったとき・ページを移動したとき・出欠を入れたとき（badge:refresh）に取り直す。
// 数字を出せるのは iPhone（ホーム画面に追加したアプリ）とパソコンの一部のブラウザだけ。Android は通知だけ。

export const BADGE_REFRESH_EVENT = 'badge:refresh'

async function syncBadge() {
  const nav = navigator as Navigator & {
    setAppBadge?: (count?: number) => Promise<void>
    clearAppBadge?: () => Promise<void>
  }
  if (!nav.setAppBadge || !nav.clearAppBadge) return
  // ログイン画面では数えない（ログイン前なので取得できない）
  if (location.pathname.startsWith('/auth')) return

  try {
    const res = await fetch('/api/push/badge', { cache: 'no-store' })
    if (!res.ok) return // 401（ログイン前）などは何もしない
    const { count } = await res.json()
    if (typeof count !== 'number') return
    if (count > 0) await nav.setAppBadge(count)
    else await nav.clearAppBadge()
  } catch {
    // 無視
  }
}

export default function PwaClient() {
  const pathname = usePathname()

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((error) => {
      console.error('Service Worker の登録に失敗しました:', error)
    })
  }, [])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncBadge()
    }
    const onRefresh = () => syncBadge()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener(BADGE_REFRESH_EVENT, onRefresh)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener(BADGE_REFRESH_EVENT, onRefresh)
    }
  }, [])

  useEffect(() => {
    syncBadge()
  }, [pathname])

  return null
}
