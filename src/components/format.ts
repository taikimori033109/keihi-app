// ============================================================
// 表示の整え方(金額・日付)
// ============================================================

export const yen = (n: number): string => `${n.toLocaleString('ja-JP')} 円`

/** YYYY-MM-DD → YYYY/MM/DD */
export const ymd = (date: string): string => date.replaceAll('-', '/')

/** ISO の日時 → YYYY/MM/DD HH:mm(この端末の時刻) */
export function dateTime(iso: string): string {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** 今日(この端末の日付)を YYYY-MM-DD で */
export function todayYmd(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}
