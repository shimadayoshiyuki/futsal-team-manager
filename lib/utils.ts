import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// APIで受け取ったIDがUUIDの形をしているか（DBに渡す前の入力チェック用）
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}

// 日本時間の「今日の0時」（イベント一覧は、開始時刻を過ぎてもその日が終わるまで表示する）
export function startOfTodayJst(now: Date = new Date()): Date {
  const jstOffset = 9 * 60 * 60 * 1000
  const jstTime = new Date(now.getTime() + jstOffset)
  jstTime.setUTCHours(0, 0, 0, 0)
  return new Date(jstTime.getTime() - jstOffset)
}
