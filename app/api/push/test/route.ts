import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { isPushConfigured, sendPushToUsers } from '@/lib/push'

// 自分の端末にだけテスト通知を送る（連打できないよう1人30秒に1回まで）
const COOLDOWN_MS = 30 * 1000
const lastSentAt = new Map<string, number>()

export async function POST(request: Request) {
  try {
    const currentUser = await getCurrentUser()
    if (!currentUser?.profile) {
      return NextResponse.json({ error: 'ログインが必要です' }, { status: 401 })
    }
    if (!isPushConfigured()) {
      return NextResponse.json({ error: 'サーバーで通知の設定がされていません' }, { status: 503 })
    }

    const userId = currentUser.userId
    const now = Date.now()
    if (now - (lastSentAt.get(userId) ?? 0) < COOLDOWN_MS) {
      return NextResponse.json({ error: '少し時間をおいてからお試しください' }, { status: 429 })
    }
    lastSentAt.set(userId, now)
    if (lastSentAt.size > 1000) lastSentAt.clear()

    const result = await sendPushToUsers(
      {
        title: 'テスト通知',
        body: '通知が届きました。新しい予定が入るとこのようにお知らせします ⚽',
        url: '/',
        tag: 'test',
      },
      { userIds: [userId] }
    )

    if (result.sent === 0) {
      return NextResponse.json(
        { error: 'この端末に通知を送れませんでした。通知を一度オフにして、もう一度オンにしてください' },
        { status: 404 }
      )
    }
    return NextResponse.json({ success: true, ...result })
  } catch (error: any) {
    console.error('[Push] test error:', error?.message ?? error)
    return NextResponse.json({ error: 'テスト通知を送れませんでした' }, { status: 500 })
  }
}
