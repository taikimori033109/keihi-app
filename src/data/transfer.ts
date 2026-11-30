// ============================================================
// JSON の書き出し・読み込み(データを持ち運ぶ・別のブラウザへ移す)
//   領収書の画像も data: URL のまま一緒に書き出す。ファイルの無い古い書き出しも読める
// ============================================================
import { cleanFiles, DataFormatError, migrate, type AppData, type StoredFile } from './schema'

const APP_MARK = 'keihi-app'

export function exportJson(data: AppData, files: readonly StoredFile[] = [], now = new Date()): string {
  return JSON.stringify({ app: APP_MARK, exportedAt: now.toISOString(), data, files }, null, 2)
}

export function importJson(text: string): { data: AppData; files: StoredFile[] } {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new DataFormatError('JSON として読めません')
  }
  if (typeof parsed !== 'object' || parsed === null || (parsed as { app?: unknown }).app !== APP_MARK) {
    throw new DataFormatError('このアプリで書き出したファイルではありません')
  }
  const data = migrate((parsed as { data?: unknown }).data)
  // 業務データに出てくる会社のファイルだけを残す
  const companyIds = new Set(data.companies.map((c) => c.id))
  const files = cleanFiles((parsed as { files?: unknown }).files).filter((f) => companyIds.has(f.companyId))
  return { data, files }
}
