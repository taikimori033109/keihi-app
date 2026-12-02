// ============================================================
// 法人カード: カード会社の明細(CSV)の読み取り・取り込み・申請との突合
//   ・申請の明細の「支払い方法」が法人カードなら、cardId を持つ(立替なら null)
//   ・カードの明細(CardTransaction)と申請の明細の結びつき(突合)は、カードの明細の側に持つ(申請の中身は変えない)
//   ・自動の突合: 同じカード・同じ金額・日付の差が 3 日以内で、候補が 1 つに決まるものだけ結ぶ。迷うものは経理が手で結ぶ
// ============================================================
import type { Expense, ExpenseLine } from './expense'

export interface CorporateCard {
  id: string
  companyId: string
  /** 画面に出す名前(例: 法人カード(営業部)) */
  name: string
  /** カード番号の下 4 桁(画面で見分けるためだけ。番号そのものは持たない) */
  last4: string
  /** 使う人(カードの名義の社員) */
  holderId: string
}

/** 突合の相手(申請と、その中の明細) */
export interface CardMatch { expenseId: string; lineId: string }

export interface CardTransaction {
  id: string
  companyId: string
  cardId: string
  /** 利用日(YYYY-MM-DD) */
  date: string
  /** 利用先(カード会社の明細の表記) */
  merchant: string
  /** 利用金額(円。1 円以上) */
  amount: number
  /** 取り込んだ日時(ISO) */
  importedAt: string
  /** 突合した申請の明細。まだなら null */
  match: CardMatch | null
}

export const cardLabel = (c: Pick<CorporateCard, 'name' | 'last4'>): string => `${c.name}(…${c.last4})`

// ---- CSV の読み取り ------------------------------------------------------------

/** CSV を行と列に分ける(ダブルクォートの中のカンマ・改行・"" に対応) */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const s = text.replace(/^﻿/, '')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length > 0) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((v) => v.trim() !== ''))
}

/** 日付を YYYY-MM-DD にする(2026/11/5・2026-11-05・2026年11月5日)。読めなければ null */
export function normalizeDate(raw: string): string | null {
  const m = raw.normalize('NFKC').trim().match(/^(\d{4})[/\-.年](\d{1,2})[/\-.月](\d{1,2})日?$/)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const dt = new Date(Date.UTC(y, mo - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** 金額を整数にする(カンマ・円・¥・空白を除く)。読めなければ null */
export function normalizeAmount(raw: string): number | null {
  const t = raw.normalize('NFKC').replace(/[,\s円¥\\]/g, '')
  if (!/^-?\d+$/.test(t)) return null
  return Number(t)
}

const DATE_HEADERS = ['利用日', 'ご利用日', '日付', '利用年月日', 'date']
const MERCHANT_HEADERS = ['利用先', 'ご利用先', '利用店名', 'ご利用店名', '加盟店', '摘要', '内容', 'merchant']
const AMOUNT_HEADERS = ['利用金額', 'ご利用金額', '金額', '支払金額', 'amount']

const findColumn = (header: string[], names: readonly string[]) => {
  const h = header.map((v) => v.normalize('NFKC').trim().toLowerCase())
  for (const n of names) {
    const i = h.findIndex((v) => v === n.toLowerCase())
    if (i >= 0) return i
  }
  for (const n of names) {
    const i = h.findIndex((v) => v.includes(n.toLowerCase()))
    if (i >= 0) return i
  }
  return -1
}

export interface ParsedRow { date: string; merchant: string; amount: number }
export interface ParseResult { rows: ParsedRow[]; errors: { line: number; message: string }[] }

/**
 * カード会社の明細の CSV を読む。1 行目は見出し(利用日・利用先・利用金額など。並び順は問わない)
 *   返金・0 円の行は取り込まない(errors に理由を入れる)
 */
export function parseCardCsv(text: string): ParseResult {
  const table = parseCsv(text)
  if (table.length === 0) return { rows: [], errors: [{ line: 1, message: 'CSV が空です' }] }
  const [header, ...body] = table
  const cols = { date: findColumn(header, DATE_HEADERS), merchant: findColumn(header, MERCHANT_HEADERS), amount: findColumn(header, AMOUNT_HEADERS) }
  if (cols.date < 0 || cols.merchant < 0 || cols.amount < 0) {
    return { rows: [], errors: [{ line: 1, message: '見出しの行に「利用日」「利用先」「利用金額」が見つかりません' }] }
  }
  const rows: ParsedRow[] = []
  const errors: ParseResult['errors'] = []
  body.forEach((r, i) => {
    const line = i + 2
    const date = normalizeDate(r[cols.date] ?? '')
    const merchant = (r[cols.merchant] ?? '').normalize('NFKC').trim()
    const amount = normalizeAmount(r[cols.amount] ?? '')
    if (!date) errors.push({ line, message: '利用日が読めません' })
    else if (!merchant) errors.push({ line, message: '利用先が空です' })
    else if (amount === null) errors.push({ line, message: '利用金額が読めません' })
    else if (amount <= 0) errors.push({ line, message: '返金・0 円の行は取り込みません' })
    else rows.push({ date, merchant, amount })
  })
  return { rows, errors }
}

/** 文字コード: UTF-8 で読めなければ Shift_JIS(国内のカード会社の CSV に多い)で読む */
export function decodeCsv(bytes: Uint8Array): string {
  const utf8 = new TextDecoder('utf-8').decode(bytes)
  if (!utf8.includes('�')) return utf8
  try {
    return new TextDecoder('shift_jis').decode(bytes)
  } catch {
    return utf8
  }
}

// ---- 取り込み(重複の除外) --------------------------------------------------------

/** 重複を見分けるキー。利用先は半角カナ・全角英数の違いをならして比べる */
const txKey = (cardId: string, r: ParsedRow) => `${cardId}\u0000${r.date}\u0000${r.merchant.normalize('NFKC').trim()}\u0000${r.amount}`

/**
 * 取り込む行から、すでに取り込み済みの行を除く(同じカード・利用日・利用先・金額)
 *   同じ日に同じ店で同じ金額を 2 回使うこともあるので、件数で数える(取り込み済みが 1 件・CSV に 2 件なら、1 件だけ足す)
 */
export function newRowsOnly(cardId: string, rows: readonly ParsedRow[], existing: readonly CardTransaction[]): { rows: ParsedRow[]; duplicates: number } {
  const counts = new Map<string, number>()
  for (const t of existing) if (t.cardId === cardId) counts.set(txKey(cardId, t), (counts.get(txKey(cardId, t)) ?? 0) + 1)
  const out: ParsedRow[] = []
  let duplicates = 0
  for (const r of rows) {
    const k = txKey(cardId, r)
    const left = counts.get(k) ?? 0
    if (left > 0) { counts.set(k, left - 1); duplicates++ } else out.push(r)
  }
  return { rows: out, duplicates }
}

// ---- 突合 ------------------------------------------------------------------------

/** 自動の突合で許す日付の差(日) */
export const MATCH_DAY_TOLERANCE = 3

const dayNumber = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86_400_000
}

export interface CardLine { expense: Expense; line: ExpenseLine }

/** 突合の相手になれる申請の明細: そのカード払いで、申請済み(下書きは除く)で、まだどのカード明細とも結ばれていない */
export function matchableLines(cardId: string, expenses: readonly Expense[], transactions: readonly CardTransaction[]): CardLine[] {
  const taken = new Set(transactions.flatMap((t) => (t.match ? [t.match.lineId] : [])))
  return expenses
    .filter((x) => x.status !== 'draft')
    .flatMap((expense) => expense.lines.filter((l) => l.cardId === cardId && !taken.has(l.id)).map((line) => ({ expense, line })))
}

/**
 * 自動の突合の候補。カードの明細ごとに、同じ金額で日付の差が 3 日以内の明細を探し、
 * 日付の差がいちばん小さいものが 1 つに決まるときだけ結ぶ(同じ申請の明細を 2 回は使わない)
 */
export function autoMatch(cardId: string, transactions: readonly CardTransaction[], expenses: readonly Expense[]): { transactionId: string; match: CardMatch }[] {
  const pool = matchableLines(cardId, expenses, transactions)
  const used = new Set<string>()
  const result: { transactionId: string; match: CardMatch }[] = []
  const open = transactions.filter((t) => t.cardId === cardId && t.match === null).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  for (const t of open) {
    const scored = pool
      .filter((c) => !used.has(c.line.id) && c.line.amount === t.amount)
      .map((c) => ({ c, diff: Math.abs(dayNumber(c.line.date) - dayNumber(t.date)) }))
      .filter((s) => s.diff <= MATCH_DAY_TOLERANCE)
      .sort((a, b) => a.diff - b.diff)
    if (scored.length === 0) continue
    if (scored.length > 1 && scored[1].diff === scored[0].diff) continue // 迷うので手で
    const best = scored[0].c
    used.add(best.line.id)
    result.push({ transactionId: t.id, match: { expenseId: best.expense.id, lineId: best.line.id } })
  }
  return result
}

/** カード 1 枚の突合の状況 */
export function reconciliation(cardId: string, transactions: readonly CardTransaction[], expenses: readonly Expense[]) {
  const txs = transactions.filter((t) => t.cardId === cardId)
  return {
    matched: txs.filter((t) => t.match !== null),
    /** カードの明細はあるが、申請が無い(または結ばれていない) */
    unmatchedTransactions: txs.filter((t) => t.match === null),
    /** 申請はあるが、カードの明細と結ばれていない */
    unmatchedLines: matchableLines(cardId, expenses, transactions),
  }
}

// ---- 申請の金額の内訳 ------------------------------------------------------------

/** 申請の合計のうち、立替(本人に払う)とカード払い */
export function paymentBreakdown(x: Pick<Expense, 'lines'>): { reimburse: number; card: number } {
  let reimburse = 0
  let card = 0
  for (const l of x.lines) {
    if (l.cardId) card += l.amount
    else reimburse += l.amount
  }
  return { reimburse, card }
}

/** 申請の明細のカードが、申請者の持つカードか。違う明細の番号(0 始まり)を返す */
export function foreignCardLines(x: Pick<Expense, 'lines' | 'applicantId'>, cards: readonly CorporateCard[]): number[] {
  return x.lines.flatMap((l, i) => (l.cardId && !cards.some((c) => c.id === l.cardId && c.holderId === x.applicantId) ? [i] : []))
}
