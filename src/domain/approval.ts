// ============================================================
// 承認経路と、申請・承認・差し戻し・取り下げ(立替経費・出張申請で共通)
//   承認経路: 上長 →(合計金額が会社の設定以上なら)上長の上長 → 経理
//     ・上長がいない人(社長など)は、上長の段を飛ばす
//     ・自分は自分の上長・上長の上長の段に入らない。同じ人が続くときは 1 段にまとめる
//     ・経理の段は、申請者以外の経理の担当が承認する。会社に経理が申請者しかいないときだけ、申請者が自分で確認する
//   経路は申請したときに決めて保存する(あとで上長が変わっても、申請中の経路は変えない)
//   状態を変える関数はどれも、新しい値を返す(引数は変えない)。してはいけない操作は FlowError
// ============================================================
import type { CompanySettings, Employee } from './types'
import { expenseTotal, validateExpenseInput, type ApprovalStep, type Expense, type ExpenseStatus, type HistoryAction, type HistoryEntry } from './expense'

/** 承認の流れに乗るもの(立替経費・出張申請) */
export interface Approvable {
  companyId: string
  applicantId: string
  status: ExpenseStatus
  route: ApprovalStep[]
  currentStep: number
  history: HistoryEntry[]
  updatedAt: string
}

export class FlowError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FlowError'
  }
}

/** 申請者・金額・会社の設定から、承認の段を決める */
export function buildRoute(applicant: Employee, employees: readonly Employee[], amount: number, settings: CompanySettings): ApprovalStep[] {
  const sameCompany = employees.filter((e) => e.companyId === applicant.companyId)
  const find = (id: string | null) => (id === null ? undefined : sameCompany.find((e) => e.id === id))

  const steps: ApprovalStep[] = []
  const manager = find(applicant.managerId)
  if (manager && manager.id !== applicant.id) steps.push({ kind: 'manager', approverId: manager.id })
  if (manager && amount >= settings.upperApprovalThreshold) {
    const upper = find(manager.managerId)
    if (upper && upper.id !== applicant.id && upper.id !== manager.id) steps.push({ kind: 'upperManager', approverId: upper.id })
  }
  steps.push({ kind: 'accounting', approverId: null })
  return steps
}

/** 経理の段を、この人が承認できるか */
function canDoAccounting(actor: Employee, expense: Approvable, employees: readonly Employee[]): boolean {
  if (!actor.isAccounting || actor.companyId !== expense.companyId) return false
  if (actor.id !== expense.applicantId) return true
  // 申請者が経理のとき: ほかに経理の担当がいなければ、自分で確認する
  return !employees.some((e) => e.companyId === expense.companyId && e.isAccounting && e.id !== expense.applicantId)
}

/** いまの段を、この人が承認・差し戻しできるか(自分の番か) */
export function isMyTurn(expense: Approvable, actor: Employee, employees: readonly Employee[]): boolean {
  if (expense.status !== 'pending' || actor.companyId !== expense.companyId) return false
  const step = expense.route[expense.currentStep]
  if (!step) return false
  return step.approverId === null ? canDoAccounting(actor, expense, employees) : step.approverId === actor.id
}

/** 経理の段を申請者が自分で確認することになるか(画面で注意を出す) */
export function isSelfCheck(expense: Approvable, employees: readonly Employee[]): boolean {
  const applicant = employees.find((e) => e.id === expense.applicantId)
  return !!applicant && canDoAccounting(applicant, expense, employees)
}

const entry = (action: HistoryAction, actor: Employee, now: Date, comment: string, step: ApprovalStep | null): HistoryEntry => ({
  action, actorId: actor.id, at: now.toISOString(), comment: comment.trim(), stepKind: step?.kind ?? null,
})

export const today = (now: Date) => {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}

/**
 * 承認の流れを始める(下書き・差し戻しから)。入力の問題(errors)があれば FlowError(最初の問題の文)
 *   経路は amount(合計金額)と会社の設定で決める
 */
export function startApproval<T extends Approvable>(
  item: T, actor: Employee, employees: readonly Employee[], settings: CompanySettings, amount: number, now: Date, errors: readonly { message: string }[],
): T {
  if (actor.id !== item.applicantId) throw new FlowError('申請できるのは申請者本人だけです')
  if (item.status !== 'draft' && item.status !== 'returned') throw new FlowError('この申請はいま申請できません')
  if (errors.length > 0) throw new FlowError(errors[0].message)
  return {
    ...item,
    status: 'pending',
    route: buildRoute(actor, employees, amount, settings),
    currentStep: 0,
    history: [...item.history, entry('submit', actor, now, '', null)],
    updatedAt: now.toISOString(),
  }
}

/** 立替経費を申請する */
export function submit(expense: Expense, actor: Employee, employees: readonly Employee[], settings: CompanySettings, now: Date): Expense {
  return startApproval(expense, actor, employees, settings, expenseTotal(expense), now, validateExpenseInput(expense, today(now)))
}

/** 承認する。最後の段なら承認済みになる */
export function approve<T extends Approvable>(expense: T, actor: Employee, employees: readonly Employee[], now: Date, comment = ''): T {
  if (!isMyTurn(expense, actor, employees)) throw new FlowError('この申請を承認する番ではありません')
  const step = expense.route[expense.currentStep]
  const next = expense.currentStep + 1
  return {
    ...expense,
    status: next >= expense.route.length ? 'approved' : 'pending',
    currentStep: next,
    history: [...expense.history, entry('approve', actor, now, comment, step)],
    updatedAt: now.toISOString(),
  }
}

/** 差し戻す(理由が要る)。申請者が直して、もう一度申請する(承認は最初の段からやり直し) */
export function returnToApplicant<T extends Approvable>(expense: T, actor: Employee, employees: readonly Employee[], now: Date, comment: string): T {
  if (!isMyTurn(expense, actor, employees)) throw new FlowError('この申請を差し戻す番ではありません')
  if (!comment.trim()) throw new FlowError('差し戻す理由を入れてください')
  return {
    ...expense,
    status: 'returned',
    history: [...expense.history, entry('return', actor, now, comment, expense.route[expense.currentStep])],
    updatedAt: now.toISOString(),
  }
}

/** 取り下げる(承認待ちの申請を、申請者が下書きに戻す) */
export function withdraw<T extends Approvable>(expense: T, actor: Employee, now: Date): T {
  if (actor.id !== expense.applicantId) throw new FlowError('取り下げられるのは申請者本人だけです')
  if (expense.status !== 'pending') throw new FlowError('承認待ちの申請だけ取り下げられます')
  return {
    ...expense,
    status: 'draft',
    history: [...expense.history, entry('withdraw', actor, now, '', null)],
    updatedAt: now.toISOString(),
  }
}

/** 申請者が中身を直せるか(下書き・差し戻しのときだけ) */
export const isEditable = (expense: Pick<Approvable, 'status'>): boolean => expense.status === 'draft' || expense.status === 'returned'
