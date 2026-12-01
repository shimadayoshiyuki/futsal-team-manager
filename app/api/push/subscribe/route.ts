import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentUser } from '@/lib/auth'
import { isAllowedPushEndpoint } from '@/lib/push'

const MAX_SUBSCRIPTIONS_PER_USER = 10
const GENERIC_ERROR = '通知の設定を保存できませんでした。時間をおいてもう一度お試しください'

// 暗号化の鍵は base64url の短い文字列
function isKey(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 200 && /^[A-Za-z0-9_\-=]+$/.test(value)
}

// この端末で通知を受け取るよう登録する（すでにあれば、いまログインしている人の端末として上書き）。
// user_id はブラウザから受け取らず、検証済みのセッションから決める
export async function POST(request: Request) {
  try {
    const currentUser = await getCurrentUser()
    if (!currentUser?.profile) {
      return NextResponse.json({ error: 'ログインが必要です' }, { status: 401 })
    }

    const body = await request.json().catch(() => null)
    const endpoint = body?.subscription?.endpoint
    const p256dh = body?.subscription?.keys?.p256dh
    const auth = body?.subscription?.keys?.auth

    if (!isAllowedPushEndpoint(endpoint) || !isKey(p256dh) || !isKey(auth)) {
      return NextResponse.json({ error: '通知の登録内容が正しくありません' }, { status: 400 })
    }

    const userAgent = request.headers.get('user-agent')?.slice(0, 300) ?? null
    const userId = currentUser.userId
    const supabase = createAdminClient()

    const { error } = await supabase
      .from('push_subscriptions')
      .upsert(
        { user_id: userId, endpoint, p256dh, auth, user_agent: userAgent } as never,
        { onConflict: 'endpoint' }
      )

    if (error) {
      console.error('[Push] subscribe failed:', error.message)
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 })
    }

    // 1人あたりの端末数に上限を設ける（古いものから消す）
    const { data: rows } = (await supabase
      .from('push_subscriptions')
      .select('id')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })) as { data: { id: string }[] | null }

    const extra = (rows ?? []).slice(MAX_SUBSCRIPTIONS_PER_USER).map((r) => r.id)
    if (extra.length > 0) {
      await supabase.from('push_subscriptions').delete().in('id', extra)
    }

    return NextResponse.json({ success: true })
  } catch (error: any) {
    console.error('[Push] subscribe error:', error?.message ?? error)
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 })
  }
}

// この端末の通知をやめる（自分の端末の行だけ消せる）
export async function DELETE(request: Request) {
  try {
    const currentUser = await getCurrentUser()
    if (!currentUser?.profile) {
      return NextResponse.json({ error: 'ログインが必要です' }, { status: 401 })
    }

    const body = await request.json().catch(() => null)
    const endpoint = body?.endpoint
    if (typeof endpoint !== 'string' || endpoint.length > 1000) {
      return NextResponse.json({ error: '入力内容を確認してください' }, { status: 400 })
    }

    const { error } = await createAdminClient()
      .from('push_subscriptions')
      .delete()
      .eq('endpoint', endpoint)
      .eq('user_id', currentUser.userId)

    if (error) {
      console.error('[Push] unsubscribe failed:', error.message)
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (error: any) {
    console.error('[Push] unsubscribe error:', error?.message ?? error)
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 500 })
  }
}
