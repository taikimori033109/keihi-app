// ============================================================
// 保存するデータの形と版
//   形を変えるときは DATA_VERSION を上げ、migrate に古い版からの変換を足す(保存済みのデータを捨てない)
// ============================================================
import type { Company, Employee } from '@/domain/types'

export const DATA_VERSION = 1

export interface AppData {
  version: number
  companies: Company[]
  employees: Employee[]
}

export class DataFormatError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DataFormatError'
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** 保存されていた値・読み込んだ JSON を、今の版の AppData にする。読めない形なら DataFormatError */
export function migrate(raw: unknown): AppData {
  if (!isObject(raw)) throw new DataFormatError('データの形が正しくありません')
  const version = raw.version
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) throw new DataFormatError('データの版がわかりません')
  if (version > DATA_VERSION) throw new DataFormatError('このデータは新しい版のアプリで作られています。ページを再読み込みしてください')
  if (!Array.isArray(raw.companies) || !Array.isArray(raw.employees)) throw new DataFormatError('会社・社員の一覧がありません')
  // 版 1 が最初の版なので、いまは変換は無い。版を上げたら、ここに「版 n → n+1」の変換を順に足す
  return { version: DATA_VERSION, companies: raw.companies as Company[], employees: raw.employees as Employee[] }
}
