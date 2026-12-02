// ============================================================
// 保存するデータの形と版
//   形を変えるときは DATA_VERSION を上げ、migrate に古い版からの変換を足す(保存済みのデータを捨てない)
//   版 1: 会社・社員
//   版 2: 会社に設定(承認の金額・少額特例)、立替経費
//   版 3: 立替経費を「件名 + 複数の明細」にする
//   版 4: 出張(会社の旅費規程・社員の旅費の区分・出張申請・立替経費から出張への結びつき)
//   版 5: 法人カード(カード・カードの明細と突合・申請の明細の支払い方法)
//   版 6: 仕訳(会社の勘定科目のマスタと種類との対応・申請の仕訳の書き出し済みの印)
//   版 7: 電子帳簿保存法(申請の訂正の履歴)。添付ファイルの「付けた日時」はファイルの側(cleanFiles で補う)
// ============================================================
import { DEFAULT_COMPANY_SETTINGS, type Company, type Employee } from '@/domain/types'
import type { Expense } from '@/domain/expense'
import { DEFAULT_TRAVEL_POLICY, type Trip } from '@/domain/travel'
import type { CardTransaction, CorporateCard } from '@/domain/card'
import { DEFAULT_ACCOUNT_SETTINGS } from '@/domain/accounts'

export const DATA_VERSION = 7

export interface AppData {
  version: number
  companies: Company[]
  employees: Employee[]
  expenses: Expense[]
  trips: Trip[]
  cards: CorporateCard[]
  cardTransactions: CardTransaction[]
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
  /** 付けた日時(ISO。電子帳簿保存法の入力期間の確認に使う)。わからなければ null */
  addedAt: string | null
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

/** 版 3 → 4: 会社に既定の旅費規程、社員に旅費の区分(未設定 = 規程の最後の区分)、立替経費に出張の結びつき(なし)、出張申請を空で */
function v3to4(raw: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(raw.expenses)) return raw
  const companies = (raw.companies as Record<string, unknown>[]).map((c) => ({
    ...c, settings: { ...(c.settings as object), travel: structuredClone(DEFAULT_TRAVEL_POLICY) },
  }))
  const employees = (raw.employees as Record<string, unknown>[]).map((e) => ({ ...e, travelGradeId: null }))
  const expenses = (raw.expenses as Record<string, unknown>[]).map((x) => ({ ...x, tripId: null }))
  return { ...raw, version: 4, companies, employees, expenses, trips: [] }
}

/** 版 4 → 5: 申請の明細はすべて立替(cardId なし)、カードとカードの明細を空で */
function v4to5(raw: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(raw.expenses)) return raw
  const expenses = (raw.expenses as Record<string, unknown>[]).map((x) => ({
    ...x,
    lines: Array.isArray(x.lines) ? (x.lines as Record<string, unknown>[]).map((l) => ({ ...l, cardId: null })) : x.lines,
  }))
  return { ...raw, version: 5, expenses, cards: [], cardTransactions: [] }
}

/** 版 5 → 6: 会社に既定の勘定科目、申請に「仕訳はまだ書き出していない」 */
function v5to6(raw: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(raw.expenses)) return raw
  const companies = (raw.companies as Record<string, unknown>[]).map((c) => ({
    ...c, settings: { ...(c.settings as object), accounts: structuredClone(DEFAULT_ACCOUNT_SETTINGS) },
  }))
  const expenses = (raw.expenses as Record<string, unknown>[]).map((x) => ({ ...x, journalExportedAt: null }))
  return { ...raw, version: 6, companies, expenses }
}

/** 版 6 → 7: 申請に訂正の履歴(空)を足す */
function v6to7(raw: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(raw.expenses)) return raw
  return { ...raw, version: 7, expenses: (raw.expenses as Record<string, unknown>[]).map((x) => ({ ...x, revisions: [] })) }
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
  if (cur.version === 3) cur = v3to4(cur)
  if (cur.version === 4) cur = v4to5(cur)
  if (cur.version === 5) cur = v5to6(cur)
  if (cur.version === 6) cur = v6to7(cur)
  // 版を上げたら、ここに「版 n → n+1」の変換を順に足す

  if (!Array.isArray(cur.expenses)) throw new DataFormatError('立替経費の一覧がありません')
  if (!Array.isArray(cur.trips)) throw new DataFormatError('出張申請の一覧がありません')
  if (!Array.isArray(cur.cards) || !Array.isArray(cur.cardTransactions)) throw new DataFormatError('法人カードの一覧がありません')
  return {
    version: DATA_VERSION, companies: cur.companies as Company[], employees: cur.employees as Employee[],
    expenses: cur.expenses as Expense[], trips: cur.trips as Trip[],
    cards: cur.cards as CorporateCard[], cardTransactions: cur.cardTransactions as CardTransaction[],
  }
}

/** 添付ファイルの一覧として読めるものだけを残す(読み込んだ JSON 用) */
export function cleanFiles(raw: unknown): StoredFile[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((f): f is Record<string, unknown> & Omit<StoredFile, 'addedAt'> =>
      isObject(f) && typeof f.id === 'string' && typeof f.companyId === 'string' && typeof f.name === 'string'
      && typeof f.type === 'string' && typeof f.dataUrl === 'string' && f.dataUrl.startsWith('data:'))
    // 付けた日時が無い古いファイルは null(わからない)
    .map((f) => ({ id: f.id, companyId: f.companyId, name: f.name, type: f.type, dataUrl: f.dataUrl, addedAt: typeof f.addedAt === 'string' ? f.addedAt : null }))
}
