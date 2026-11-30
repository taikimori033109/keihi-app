// ============================================================
// 立替経費(社員が立て替えて払った経費の精算)の型と、経費の種類
// ============================================================
import type { TaxCategory } from './invoice'

export type ExpenseCategoryId = 'train' | 'taxi' | 'meeting' | 'entertainment' | 'supplies' | 'communication' | 'books' | 'other'

export interface ExpenseCategory {
  id: ExpenseCategoryId
  label: string
  /** 入力のときに最初に選ぶ税区分 */
  defaultTax: TaxCategory
  /** 公共交通機関の運賃か(3 万円未満なら適格請求書が要らない) */
  isPublicTransport: boolean
}

export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  { id: 'train', label: '電車・バス', defaultTax: 'standard10', isPublicTransport: true },
  { id: 'taxi', label: 'タクシー', defaultTax: 'standard10', isPublicTransport: false },
  { id: 'meeting', label: '会議費', defaultTax: 'standard10', isPublicTransport: false },
  { id: 'entertainment', label: '接待交際費', defaultTax: 'standard10', isPublicTransport: false },
  { id: 'supplies', label: '消耗品費', defaultTax: 'standard10', isPublicTransport: false },
  { id: 'communication', label: '通信費', defaultTax: 'standard10', isPublicTransport: false },
  { id: 'books', label: '新聞図書費', defaultTax: 'standard10', isPublicTransport: false },
  { id: 'other', label: 'その他', defaultTax: 'standard10', isPublicTransport: false },
]

export function categoryOf(id: ExpenseCategoryId): ExpenseCategory {
  return EXPENSE_CATEGORIES.find((c) => c.id === id) ?? EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1]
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

export interface Expense {
  id: string
  companyId: string
  applicantId: string
  /** 支払った日(YYYY-MM-DD) */
  date: string
  category: ExpenseCategoryId
  /** 支払先(店・会社の名前) */
  payee: string
  /** 何のための支払いか */
  purpose: string
  /** 税込金額(円) */
  amount: number
  taxCategory: TaxCategory
  /** 適格請求書の登録番号。無ければ null */
  invoiceNumber: string | null
  /** 領収書の画像の ID(保存先の files に入っている) */
  receiptIds: string[]
  status: ExpenseStatus
  /** 申請したときに決めた承認の段(あとで組織が変わっても変えない) */
  route: ApprovalStep[]
  /** いま承認を待っている段の位置(route の添字)。承認待ちでないときは意味を持たない */
  currentStep: number
  history: HistoryEntry[]
  createdAt: string
  updatedAt: string
}

/** 申請者が入力する欄 */
export type ExpenseInput = Pick<Expense, 'date' | 'category' | 'payee' | 'purpose' | 'amount' | 'taxCategory' | 'invoiceNumber' | 'receiptIds'>

export interface InputError { field: keyof ExpenseInput; message: string }

/** 入力の確認(申請するとき)。問題が無ければ空の配列 */
export function validateExpenseInput(input: ExpenseInput, today: string): InputError[] {
  const errors: InputError[] = []
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) errors.push({ field: 'date', message: '支払った日を入れてください' })
  else if (input.date > today) errors.push({ field: 'date', message: '支払った日に未来の日は入れられません' })
  if (!input.payee.trim()) errors.push({ field: 'payee', message: '支払先を入れてください' })
  if (!input.purpose.trim()) errors.push({ field: 'purpose', message: '目的を入れてください' })
  if (!Number.isInteger(input.amount) || input.amount <= 0) errors.push({ field: 'amount', message: '金額は 1 円以上の整数で入れてください' })
  else if (input.amount > 10_000_000) errors.push({ field: 'amount', message: '金額が大きすぎます(1,000 万円まで)' })
  if (input.invoiceNumber !== null && !/^T\d{13}$/.test(input.invoiceNumber)) {
    errors.push({ field: 'invoiceNumber', message: '登録番号は T と 13 桁の数字です' })
  }
  return errors
}
