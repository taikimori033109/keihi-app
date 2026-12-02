// ============================================================
// 立替経費(社員が立て替えて払った経費の精算)の型と、経費の種類
//   1 つの申請(件名)に、領収書 1 枚ぶんずつの明細を複数入れる。承認経路は合計金額で決まる
// ============================================================
import { deductionOf, INVOICE_NUMBER_PATTERN, type Deduction, type TaxCategory } from './invoice'
import type { CompanySettings } from './types'
import type { Revision } from './ebook'

export type ExpenseCategoryId = 'train' | 'taxi' | 'meeting' | 'entertainment' | 'supplies' | 'communication' | 'books' | 'other' | 'dailyAllowance' | 'lodging'

export interface ExpenseCategory {
  id: ExpenseCategoryId
  label: string
  /** 入力のときに最初に選ぶ税区分 */
  defaultTax: TaxCategory
  /** 公共交通機関の運賃か(3 万円未満なら適格請求書が要らない) */
  isPublicTransport: boolean
  /** 旅費規程で決まる出張の日当・宿泊費か(出張の精算で自動で入る。手では選べない・直せない) */
  isTravelAllowance: boolean
}

export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  { id: 'train', label: '電車・バス', defaultTax: 'standard10', isPublicTransport: true, isTravelAllowance: false },
  { id: 'taxi', label: 'タクシー', defaultTax: 'standard10', isPublicTransport: false, isTravelAllowance: false },
  { id: 'meeting', label: '会議費', defaultTax: 'standard10', isPublicTransport: false, isTravelAllowance: false },
  { id: 'entertainment', label: '接待交際費', defaultTax: 'standard10', isPublicTransport: false, isTravelAllowance: false },
  { id: 'supplies', label: '消耗品費', defaultTax: 'standard10', isPublicTransport: false, isTravelAllowance: false },
  { id: 'communication', label: '通信費', defaultTax: 'standard10', isPublicTransport: false, isTravelAllowance: false },
  { id: 'books', label: '新聞図書費', defaultTax: 'standard10', isPublicTransport: false, isTravelAllowance: false },
  { id: 'other', label: 'その他', defaultTax: 'standard10', isPublicTransport: false, isTravelAllowance: false },
  { id: 'dailyAllowance', label: '出張日当', defaultTax: 'standard10', isPublicTransport: false, isTravelAllowance: true },
  { id: 'lodging', label: '宿泊費(定額)', defaultTax: 'standard10', isPublicTransport: false, isTravelAllowance: true },
]

/** 入力のときに選べる種類(日当・宿泊費は出張の精算で自動で入るので除く) */
export const SELECTABLE_CATEGORIES: readonly ExpenseCategory[] = EXPENSE_CATEGORIES.filter((c) => !c.isTravelAllowance)

export function categoryOf(id: ExpenseCategoryId): ExpenseCategory {
  return EXPENSE_CATEGORIES.find((c) => c.id === id) ?? EXPENSE_CATEGORIES.find((c) => c.id === 'other')!
}

/** 下書き・承認待ち・差し戻し・承認済み */
export type ExpenseStatus = 'draft' | 'pending' | 'returned' | 'approved'

export const EXPENSE_STATUS_LABEL: Record<ExpenseStatus, string> = {
  draft: '下書き',
  pending: '承認待ち',
  returned: '差し戻し',
  approved: '承認済み',
}

/** 承認の段の種類: 上長・上長の上長(金額が大きいとき)・経理 */
export type ApprovalStepKind = 'manager' | 'upperManager' | 'accounting'

export const APPROVAL_STEP_LABEL: Record<ApprovalStepKind, string> = {
  manager: '上長',
  upperManager: '上長の上長',
  accounting: '経理',
}

export interface ApprovalStep {
  kind: ApprovalStepKind
  /** この段を承認する人。経理の段は null(経理の担当なら誰でもよい) */
  approverId: string | null
}

export type HistoryAction = 'submit' | 'approve' | 'return' | 'withdraw'

export const HISTORY_ACTION_LABEL: Record<HistoryAction, string> = {
  submit: '申請',
  approve: '承認',
  return: '差し戻し',
  withdraw: '取り下げ',
}

export interface HistoryEntry {
  action: HistoryAction
  actorId: string
  /** ISO 8601 の日時 */
  at: string
  comment: string
  /** 承認・差し戻しをした段(申請・取り下げは null) */
  stepKind: ApprovalStepKind | null
}

/** 明細(領収書 1 枚ぶんの支払い) */
export interface ExpenseLine {
  id: string
  /** 支払った日(YYYY-MM-DD) */
  date: string
  category: ExpenseCategoryId
  /** 支払先(店・会社の名前) */
  payee: string
  /** 内容の補足(区間・品名など。空でもよい) */
  memo: string
  /** 税込金額(円) */
  amount: number
  taxCategory: TaxCategory
  /** 適格請求書の登録番号。無ければ null */
  invoiceNumber: string | null
  /** 領収書の画像の ID(保存先の files に入っている) */
  receiptIds: string[]
  /** 支払い方法: 法人カードならそのカードの ID、立替(自分で払った)なら null */
  cardId: string | null
}

export interface Expense {
  id: string
  companyId: string
  applicantId: string
  /** 何のための支払いか(申請の件名) */
  title: string
  lines: ExpenseLine[]
  /** 出張の精算なら、その出張申請の ID。ふつうの立替経費は null */
  tripId: string | null
  /** 仕訳を書き出した日時(会計ソフトへの二重の取り込みを防ぐ印)。まだなら null */
  journalExportedAt: string | null
  /** 申請したあとの訂正の履歴(電子帳簿保存法の訂正・削除の履歴) */
  revisions: Revision[]
  status: ExpenseStatus
  /** 申請したときに決めた承認の段(あとで組織が変わっても変えない) */
  route: ApprovalStep[]
  /** いま承認を待っている段の位置(route の添字)。承認待ちでないときは意味を持たない */
  currentStep: number
  history: HistoryEntry[]
  createdAt: string
  updatedAt: string
}

/** 1 つの申請に入れられる明細の数 */
export const MAX_LINES = 30

/** 申請者が入力する欄 */
export type ExpenseInput = Pick<Expense, 'title' | 'lines'>

/** 合計金額(承認経路はこの金額で決まる) */
export const expenseTotal = (x: Pick<Expense, 'lines'>): number => x.lines.reduce((sum, l) => sum + l.amount, 0)

/** すべての明細の領収書の ID */
export const expenseReceiptIds = (x: Pick<Expense, 'lines'>): string[] => x.lines.flatMap((l) => l.receiptIds)

/** 支払った日の範囲(最初と最後)。明細が無ければ null */
export function expenseDateRange(x: Pick<Expense, 'lines'>): { from: string; to: string } | null {
  const dates = x.lines.map((l) => l.date).filter((d) => d !== '').sort()
  return dates.length === 0 ? null : { from: dates[0], to: dates[dates.length - 1] }
}

/** 明細ごとの控除と、その合計 */
export function expenseDeduction(x: Pick<Expense, 'lines'>, settings: CompanySettings): { lines: Deduction[]; tax: number; deductible: number } {
  const lines = x.lines.map((l) => deductionOf({
    date: l.date, amount: l.amount, taxCategory: l.taxCategory, invoiceNumber: l.invoiceNumber,
    isPublicTransport: categoryOf(l.category).isPublicTransport, isTravelAllowance: categoryOf(l.category).isTravelAllowance,
    smallAmountSpecial: settings.smallAmountSpecial,
  }))
  return { lines, tax: lines.reduce((s, d) => s + d.tax, 0), deductible: lines.reduce((s, d) => s + d.deductible, 0) }
}

export type LineField = 'date' | 'payee' | 'amount' | 'invoiceNumber'

/** 入力の誤り。line が null なら申請全体(件名・明細の数・合計)の誤り */
export interface InputError { line: number | null; field: LineField | 'title' | 'lines'; message: string }

/** 入力の確認(申請するとき)。問題が無ければ空の配列 */
export function validateExpenseInput(input: ExpenseInput & { tripId?: string | null }, today: string): InputError[] {
  const errors: InputError[] = []
  if (!input.title.trim()) errors.push({ line: null, field: 'title', message: '目的(件名)を入れてください' })
  if (input.lines.length === 0) errors.push({ line: null, field: 'lines', message: '明細を 1 件以上入れてください' })
  if (input.lines.length > MAX_LINES) errors.push({ line: null, field: 'lines', message: `明細は ${MAX_LINES} 件までです` })
  input.lines.forEach((l, i) => {
    const err = (field: LineField, message: string) => errors.push({ line: i, field, message: `明細 ${i + 1}: ${message}` })
    if (!/^\d{4}-\d{2}-\d{2}$/.test(l.date)) err('date', '支払った日を入れてください')
    else if (l.date > today) err('date', '支払った日に未来の日は入れられません')
    if (!l.payee.trim()) err('payee', '支払先を入れてください')
    if (!Number.isInteger(l.amount) || l.amount <= 0) err('amount', '金額は 1 円以上の整数で入れてください')
    else if (l.amount > 10_000_000) err('amount', '金額が大きすぎます(1,000 万円まで)')
    if (l.invoiceNumber !== null && !INVOICE_NUMBER_PATTERN.test(l.invoiceNumber)) err('invoiceNumber', '登録番号は T と 13 桁の数字です')
    if (categoryOf(l.category).isTravelAllowance && !input.tripId) errors.push({ line: i, field: 'lines', message: `明細 ${i + 1}: 日当・宿泊費は出張の精算でだけ使えます` })
  })
  if (errors.length === 0 && expenseTotal(input) > 10_000_000) errors.push({ line: null, field: 'lines', message: '合計が大きすぎます(1,000 万円まで)' })
  return errors
}
