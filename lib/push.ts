import webpush from 'web-push'
import { createAdminClient } from '@/lib/supabase/admin'
import { startOfTodayJst } from '@/lib/utils'

// Web Push（ホーム画面に追加したアプリ・ブラウザへの通知）の送信。サーバー専用。
//
// 鍵（VAPID）は環境変数から読む。未設定なら通知は送らずログだけ残す（LINE 通知など他の処理は止めない）。
//   NEXT_PUBLIC_VAPID_PUBLIC_KEY  公開鍵（ブラウザにも渡す）
//   VAPID_PRIVATE_KEY             秘密鍵（サーバーだけ）
//   VAPID_SUBJECT                 連絡先（https://〜 か mailto:〜）。未設定ならサイトのURL

export interface PushPayload {
  title: string
  body: string
  url: string
  tag?: string
}

export interface PushResult {
  sent: number
  failed: number
  removed: number
}

// 端末の宛先として受け付ける配信サーバー（それ以外のURLにはサーバーからリクエストを送らない）
const ALLOWED_PUSH_HOST_SUFFIXES = [
  '.googleapis.com', // Chrome / Android / Edge(Chromium)
  '.push.apple.com', // Safari / iPhone
  '.push.services.mozilla.com', // Firefox
  '.notify.windows.com', // 旧 Edge
]

export function isAllowedPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return false
  try {
    const url = new URL(endpoint)
    if (url.protocol !== 'https:') return false
    const host = url.hostname.toLowerCase()
    return ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))
  } catch {
    return false
  }
}

let vapidReady: boolean | null = null

function ensureVapid(): boolean {
  if (vapidReady !== null) return vapidReady

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  const subject = process.env.VAPID_SUBJECT || process.env.NEXT_PUBLIC_SITE_URL

  if (!publicKey || !privateKey || !subject) {
    console.warn('[Push] VAPID の環境変数が未設定のため、プッシュ通知は送りません')
    vapidReady = false
    return false
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey)
    vapidReady = true
  } catch (error: any) {
    console.error('[Push] VAPID の設定に失敗しました:', error?.message ?? error)
    vapidReady = false
  }
  return vapidReady
}

export function isPushConfigured(): boolean {
  return ensureVapid()
}

// 今日以降の予定のうち、出欠をまだ入れていない数（アプリのアイコンに出す数字）。
// 「未定」も入力済みとして数える（本人が一度見て答えているため）
export async function getUnansweredCounts(userIds: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  if (userIds.length === 0) return counts

  const supabase = createAdminClient()

  // トップ画面と同じ範囲（今日の0時以降・先頭50件）
  const { data: events, error: eventsError } = (await supabase
    .from('events')
    .select('id')
    .gte('start_time', startOfTodayJst().toISOString())
    .order('start_time', { ascending: true })
    .limit(50)) as { data: { id: string }[] | null; error: any }

  if (eventsError) throw new Error(`events: ${eventsError.message}`)

  const eventIds = (events ?? []).map((e) => e.id)
  for (const userId of userIds) counts.set(userId, eventIds.length)
  if (eventIds.length === 0) return counts

  const { data: answered, error: attendancesError } = (await supabase
    .from('attendances')
    .select('user_id, event_id')
    .in('event_id', eventIds)
    .in('user_id', userIds)) as { data: { user_id: string; event_id: string }[] | null; error: any }

  if (attendancesError) throw new Error(`attendances: ${attendancesError.message}`)

  for (const row of answered ?? []) {
    const current = counts.get(row.user_id)
    if (current !== undefined) counts.set(row.user_id, Math.max(0, current - 1))
  }
  return counts
}

interface SubscriptionRow {
  id: string
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
}

// 通知を送る。userIds を省くと、通知をオンにしている全員に送る。
// 1台ごとに、その人の未入力の予定の数をアイコンの数字として付ける（対応している端末だけ表示される）
export async function sendPushToUsers(
  payload: PushPayload,
  options: { userIds?: string[] } = {}
): Promise<PushResult> {
  const result: PushResult = { sent: 0, failed: 0, removed: 0 }
  if (!ensureVapid()) return result

  const supabase = createAdminClient()
  let query = supabase.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth')
  if (options.userIds) {
    if (options.userIds.length === 0) return result
    query = query.in('user_id', options.userIds)
  }

  const { data, error } = (await query) as { data: SubscriptionRow[] | null; error: any }
  if (error) throw new Error(`push_subscriptions: ${error.message}`)

  const subscriptions = (data ?? []).filter((s) => isAllowedPushEndpoint(s.endpoint))
  if (subscriptions.length === 0) return result

  // 数字が出せなくても通知そのものは送る
  let badgeCounts = new Map<string, number>()
  try {
    badgeCounts = await getUnansweredCounts([...new Set(subscriptions.map((s) => s.user_id))])
  } catch (error: any) {
    console.error('[Push] 未入力の数の取得に失敗しました:', error?.message ?? error)
  }

  const expiredIds: string[] = []

  const outcomes = await Promise.allSettled(
    subscriptions.map((sub) =>
      webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify({ ...payload, badgeCount: badgeCounts.get(sub.user_id) ?? null }),
        { TTL: 24 * 60 * 60, urgency: 'normal' }
      )
    )
  )

  outcomes.forEach((outcome, i) => {
    if (outcome.status === 'fulfilled') {
      result.sent += 1
      return
    }
    const statusCode = (outcome.reason as any)?.statusCode
    // 404・410 は「この端末はもう通知を受け取らない」（アプリ削除・通知オフなど）。宛先を消す
    if (statusCode === 404 || statusCode === 410) {
      expiredIds.push(subscriptions[i].id)
    } else {
      result.failed += 1
      console.error(`[Push] 送信に失敗しました (status ${statusCode ?? 'unknown'})`)
    }
  })

  if (expiredIds.length > 0) {
    const { error: deleteError } = await supabase.from('push_subscriptions').delete().in('id', expiredIds)
    if (deleteError) {
      console.error('[Push] 期限切れの宛先の削除に失敗しました:', deleteError.message)
    } else {
      result.removed = expiredIds.length
    }
  }

  return result
}
