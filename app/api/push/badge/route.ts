import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { getUnansweredCounts } from '@/lib/push'

export const dynamic = 'force-dynamic'

// アプリのアイコンに出す数字（今日以降の予定のうち、出欠をまだ入れていない数）
export async function GET() {
  try {
    const currentUser = await getCurrentUser()
    if (!currentUser?.profile) {
      return NextResponse.json({ error: 'ログインが必要です' }, { status: 401 })
    }

    const counts = await getUnansweredCounts([currentUser.userId])
    return NextResponse.json(
      { count: counts.get(currentUser.userId) ?? 0 },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (error: any) {
    console.error('[Push] badge error:', error?.message ?? error)
    return NextResponse.json({ error: '取得できませんでした' }, { status: 500 })
  }
}
