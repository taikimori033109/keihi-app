// ============================================================
// 保存するデータの形と版
//   形を変えるときは DATA_VERSION を上げ、migrate に古い版からの変換を足す(保存済みのデータを捨てない)
//   版 1: 会社・社員
//   版 2: 会社に設定(承認の金額・少額特例)、立替経費
//   版 3: 立替経費を「件名 + 複数の明細」にする
// ============================================================
import { DEFAULT_COMPANY_SETTINGS, type Company, type Employee } from '@/domain/types'
import type { Expense } from '@/domain/expense'

export const DATA_VERSION = 3

export interface AppData {
  version: number
  companies: Company[]
  employees: Employee[]
  expenses: Expense[]
}

/** 領収書などの添付ファイル。重いので AppData とは別に保存する(src/data/repository.ts) */
export interface StoredFile {
  id: string
  companyId: string
  name: string
  /** MIME の種類(image/png など) */
  type: string
  /** 中身(data: URL) */
  dataUrl: string
}

export class DataFormatError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DataFormatError'
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** 版 1 → 2: 会社に既定の設定を入れ、立替経費を空で足す */
function v1to2(raw: Record<string, unknown>): Record<string, unknown> {
  const companies = (raw.companies as Record<string, unknown>[]).map((c) => ({ ...c, settings: { ...DEFAULT_COMPANY_SETTINGS } }))
  return { ...raw, version: 2, companies, expenses: [] }
}

/** 版 2 → 3: 立替経費の 1 件の中身を、明細 1 件にする(目的は件名に) */
function v2to3(raw: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(raw.expenses)) return raw // 立替経費が無い壊れたデータは、あとの確認で弾く
  const expenses = (raw.expenses as Record<string, unknown>[]).map((x) => {
    const { date, category, payee, purpose, amount, taxCategory, invoiceNumber, receiptIds, ...rest } = x
    return {
      ...rest,
      title: purpose,
      lines: [{ id: `${String(x.id)}-1`, date, category, payee, memo: '', amount, taxCategory, invoiceNumber, receiptIds }],
    }
  })
  return { ...raw, version: 3, expenses }
}

/** 保存されていた値・読み込んだ JSON を、今の版の AppData にする。読めない形なら DataFormatError */
export function migrate(raw: unknown): AppData {
  if (!isObject(raw)) throw new DataFormatError('データの形が正しくありません')
  const version = raw.version
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) throw new DataFormatError('データの版がわかりません')
  if (version > DATA_VERSION) throw new DataFormatError('このデータは新しい版のアプリで作られています。ページを再読み込みしてください')
  if (!Array.isArray(raw.companies) || !Array.isArray(raw.employees)) throw new DataFormatError('会社・社員の一覧がありません')

  let cur = raw
  if (cur.version === 1) cur = v1to2(cur)
  if (cur.version === 2) cur = v2to3(cur)
  // 版を上げたら、ここに「版 n → n+1」の変換を順に足す

  if (!Array.isArray(cur.expenses)) throw new DataFormatError('立替経費の一覧がありません')
  return { version: DATA_VERSION, companies: cur.companies as Company[], employees: cur.employees as Employee[], expenses: cur.expenses as Expense[] }
}

/** 添付ファイルの一覧として読めるものだけを残す(読み込んだ JSON 用) */
export function cleanFiles(raw: unknown): StoredFile[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((f): f is StoredFile =>
    isObject(f) && typeof f.id === 'string' && typeof f.companyId === 'string' && typeof f.name === 'string'
    && typeof f.type === 'string' && typeof f.dataUrl === 'string' && f.dataUrl.startsWith('data:'))
}
