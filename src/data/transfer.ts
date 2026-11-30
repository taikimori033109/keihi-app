// ============================================================
// JSON の書き出し・読み込み(データを持ち運ぶ・別のブラウザへ移す)
// ============================================================
import { DataFormatError, migrate, type AppData } from './schema'

const APP_MARK = 'keihi-app'

export function exportJson(data: AppData, now = new Date()): string {
  return JSON.stringify({ app: APP_MARK, exportedAt: now.toISOString(), data }, null, 2)
}

export function importJson(text: string): AppData {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new DataFormatError('JSON として読めません')
  }
  if (typeof parsed !== 'object' || parsed === null || (parsed as { app?: unknown }).app !== APP_MARK) {
    throw new DataFormatError('このアプリで書き出したファイルではありません')
  }
  return migrate((parsed as { data?: unknown }).data)
}
