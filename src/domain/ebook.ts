// ============================================================
// 電子帳簿保存法(電子取引・スキャナ保存)にそった扱い
//   ・検索: 取引年月日・取引金額・取引先で探せる(日付と金額は範囲で、項目を組み合わせて)
//   ・訂正の履歴: 一度申請した申請を直したら、誰が・いつ・何を変えたかを残す(訂正前の領収書の画像も消さない)
//   ・削除の防止: 一度申請した申請は消せない(取り下げ・差し戻しのあとも)
//   ・入力期間: 領収書の画像は、取引日から 2 か月と 7 営業日以内に付ける(過ぎていたら知らせる)
//   要件の細部(解像度・タイムスタンプ・事務処理規程など)はこのデモでは扱わない
// ============================================================
import { categoryOf, type Expense, type ExpenseLine } from './expense'
import { TAX_CATEGORY_LABEL } from './invoice'

// ---- 訂正の履歴 ------------------------------------------------------------------

export type Change =
  | { kind: 'title'; before: string; after: string }
  | { kind: 'lineAdded'; lineId: string; summary: string }
  | { kind: 'lineRemoved'; lineId: string; summary: string }
  | { kind: 'lineChanged'; lineId: string; field: string; before: string; after: string }
  | { kind: 'receiptAdded'; lineId: string; fileId: string }
  | { kind: 'receiptRemoved'; lineId: string; fileId: string }

export interface Revision {
  /** ISO 8601 の日時 */
  at: string
  actorId: string
  changes: Change[]
}

/** 明細の短い説明(履歴に残す) */
export const lineSummary = (l: ExpenseLine): string => `${l.date} ${l.payee} ${l.amount.toLocaleString('ja-JP')} 円`

/** 見比べる明細の項目(履歴に出す名前と、文字にする方法) */
const LINE_FIELDS: readonly { field: string; value: (l: ExpenseLine) => string }[] = [
  { field: '支払った日', value: (l) => l.date },
  { field: '種類', value: (l) => categoryOf(l.category).label },
  { field: '支払先', value: (l) => l.payee },
  { field: '内容', value: (l) => l.memo },
  { field: '金額', value: (l) => `${l.amount.toLocaleString('ja-JP')} 円` },
  { field: '税区分', value: (l) => TAX_CATEGORY_LABEL[l.taxCategory] },
  { field: '登録番号', value: (l) => l.invoiceNumber ?? 'なし' },
  { field: '支払い方法', value: (l) => (l.cardId ? '法人カード' : '立替') },
]

/** 申請の中身(件名と明細)の違い。同じなら空の配列 */
export function diffExpense(before: Pick<Expense, 'title' | 'lines'>, after: Pick<Expense, 'title' | 'lines'>): Change[] {
  const changes: Change[] = []
  if (before.title !== after.title) changes.push({ kind: 'title', before: before.title, after: after.title })
  for (const b of before.lines) {
    const a = after.lines.find((l) => l.id === b.id)
    if (!a) {
      changes.push({ kind: 'lineRemoved', lineId: b.id, summary: lineSummary(b) })
      for (const f of b.receiptIds) changes.push({ kind: 'receiptRemoved', lineId: b.id, fileId: f })
      continue
    }
    for (const { field, value } of LINE_FIELDS) {
      if (value(b) !== value(a)) changes.push({ kind: 'lineChanged', lineId: b.id, field, before: value(b), after: value(a) })
    }
    for (const f of b.receiptIds) if (!a.receiptIds.includes(f)) changes.push({ kind: 'receiptRemoved', lineId: b.id, fileId: f })
    for (const f of a.receiptIds) if (!b.receiptIds.includes(f)) changes.push({ kind: 'receiptAdded', lineId: b.id, fileId: f })
  }
  for (const a of after.lines) {
    if (before.lines.some((l) => l.id === a.id)) continue
    changes.push({ kind: 'lineAdded', lineId: a.id, summary: lineSummary(a) })
    for (const f of a.receiptIds) changes.push({ kind: 'receiptAdded', lineId: a.id, fileId: f })
  }
  return changes
}

/** 一度でも申請したか(したら、訂正は履歴に残し、削除はできない) */
export const wasEverSubmitted = (x: Pick<Expense, 'history'>): boolean => x.history.some((h) => h.action === 'submit')

/** 履歴に残っている(訂正で外した)領収書の画像の ID。消さずに残す */
export const revisionFileIds = (x: Pick<Expense, 'revisions'>): string[] =>
  x.revisions.flatMap((r) => r.changes.flatMap((c) => (c.kind === 'receiptRemoved' || c.kind === 'receiptAdded' ? [c.fileId] : [])))

/** 履歴の 1 行の文 */
export function changeText(c: Change, fileName: (id: string) => string): string {
  switch (c.kind) {
    case 'title': return `件名: 「${c.before}」→「${c.after}」`
    case 'lineAdded': return `明細を足した: ${c.summary}`
    case 'lineRemoved': return `明細を外した: ${c.summary}`
    case 'lineChanged': return `${c.field}: 「${c.before}」→「${c.after}」`
    case 'receiptAdded': return `領収書を付けた: ${fileName(c.fileId)}`
    case 'receiptRemoved': return `領収書を外した: ${fileName(c.fileId)}(画像は残しています)`
  }
}

// ---- 検索 ------------------------------------------------------------------------

export interface RecordQuery {
  /** 取引年月日の範囲(YYYY-MM-DD。空なら制限なし) */
  dateFrom: string
  dateTo: string
  /** 取引金額の範囲(円。null なら制限なし) */
  amountMin: number | null
  amountMax: number | null
  /** 取引先(部分一致。半角・全角・大文字小文字の違いはならす。空なら制限なし) */
  payee: string
}

export const EMPTY_QUERY: RecordQuery = { dateFrom: '', dateTo: '', amountMin: null, amountMax: null, payee: '' }

const fold = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '')

/** 保存している取引(申請済みの申請の明細)を探す。下書きは除く。取引日の新しい順 */
export function searchRecords(expenses: readonly Expense[], q: RecordQuery): { expense: Expense; line: ExpenseLine }[] {
  const payee = fold(q.payee)
  return expenses
    .filter((x) => x.status !== 'draft' || wasEverSubmitted(x))
    .flatMap((expense) => expense.lines.map((line) => ({ expense, line })))
    .filter(({ line }) =>
      (q.dateFrom === '' || line.date >= q.dateFrom)
      && (q.dateTo === '' || line.date <= q.dateTo)
      && (q.amountMin === null || line.amount >= q.amountMin)
      && (q.amountMax === null || line.amount <= q.amountMax)
      && (payee === '' || fold(line.payee).includes(payee)))
    .sort((a, b) => b.line.date.localeCompare(a.line.date) || a.expense.id.localeCompare(b.expense.id))
}

/** 検索の条件の確認(範囲が逆になっていないか) */
export function validateQuery(q: RecordQuery): string[] {
  const errors: string[] = []
  if (q.dateFrom && q.dateTo && q.dateFrom > q.dateTo) errors.push('取引日の範囲が逆です')
  if (q.amountMin !== null && q.amountMax !== null && q.amountMin > q.amountMax) errors.push('金額の範囲が逆です')
  return errors
}

// ---- 入力期間(スキャナ保存) ------------------------------------------------------

const toDate = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
const toYmd = (d: Date) => d.toISOString().slice(0, 10)

/**
 * 領収書の画像を付ける期限: 取引日から 2 か月後(同じ日。無ければ月末)のあと、7 営業日(土日を除く)
 *   祝日はこのデモでは数えない(実際の期限より 1〜2 日あとになることがある)
 */
export function inputDeadline(transactionDate: string): string {
  const t = toDate(transactionDate)
  const y = t.getUTCFullYear()
  const m = t.getUTCMonth() + 2
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  const d = new Date(Date.UTC(y, m, Math.min(t.getUTCDate(), last)))
  let added = 0
  while (added < 7) {
    d.setUTCDate(d.getUTCDate() + 1)
    const wd = d.getUTCDay()
    if (wd !== 0 && wd !== 6) added++
  }
  return toYmd(d)
}

/** 付けた日(YYYY-MM-DD)が入力期間を過ぎているか */
export const isLateInput = (transactionDate: string, addedOn: string): boolean => addedOn > inputDeadline(transactionDate)
