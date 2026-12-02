// ============================================================
// 申請の中身から出す情報: 合計と仕入税額控除の見込み・承認経路の進み具合
// ============================================================
import { APPROVAL_STEP_LABEL, expenseDeduction, expenseTotal, type ApprovalStep, type ExpenseLine } from '@/domain/expense'
import type { Approvable } from '@/domain/approval'
import { paymentBreakdown } from '@/domain/card'
import type { CompanySettings, Employee } from '@/domain/types'
import { yen } from './format'

/** 合計金額・含まれる消費税・控除できる税額(明細の合計) */
export function DeductionSummary({ lines, settings }: { lines: readonly ExpenseLine[]; settings: CompanySettings }) {
  const d = expenseDeduction({ lines: [...lines] }, settings)
  const pay = paymentBreakdown({ lines: [...lines] })
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      <dt className="text-slate-500">合計(税込)</dt><dd className="font-medium tabular-nums">{yen(expenseTotal({ lines: [...lines] }))}</dd>
      {pay.card > 0 && (
        <>
          <dt className="pl-3 text-slate-500">立替(本人に払う)</dt><dd className="tabular-nums">{yen(pay.reimburse)}</dd>
          <dt className="pl-3 text-slate-500">法人カード払い</dt><dd className="tabular-nums">{yen(pay.card)}</dd>
        </>
      )}
      <dt className="text-slate-500">含まれる消費税</dt><dd className="tabular-nums">{yen(d.tax)}</dd>
      <dt className="text-slate-500">控除できる税額</dt><dd className="font-medium tabular-nums">{yen(d.deductible)}</dd>
      {d.deductible < d.tax && <dd className="col-span-2 text-xs text-amber-800">登録番号の無い明細があるため、控除できない税額が {yen(d.tax - d.deductible)} あります</dd>}
    </dl>
  )
}

const stepWho = (step: ApprovalStep, employees: readonly Employee[]) =>
  step.approverId === null ? '経理の担当' : employees.find((e) => e.id === step.approverId)?.name ?? '(不明)'

/** 承認の段を左から並べる。済んだ段・いまの段・これからの段を色で分ける */
export function RouteView({ route, expense, employees }: { route: readonly ApprovalStep[]; expense?: Approvable; employees: readonly Employee[] }) {
  const stateOf = (i: number): 'done' | 'current' | 'returned' | 'todo' => {
    if (!expense) return 'todo'
    if (expense.status === 'approved') return 'done'
    if (expense.status === 'pending') return i < expense.currentStep ? 'done' : i === expense.currentStep ? 'current' : 'todo'
    if (expense.status === 'returned') return i < expense.currentStep ? 'done' : i === expense.currentStep ? 'returned' : 'todo'
    return 'todo'
  }
  const cls = {
    done: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    current: 'border-indigo-300 bg-gradient-to-br from-indigo-50 to-violet-50 text-indigo-900 ring-4 ring-indigo-100',
    returned: 'border-rose-200 bg-rose-50 text-rose-900',
    todo: 'border-slate-200 bg-white text-slate-600',
  }
  const mark = { done: '済', current: '待ち', returned: '差し戻し', todo: '' }
  return (
    <ol className="flex flex-wrap items-center gap-2 text-sm" aria-label="承認経路">
      {route.map((s, i) => {
        const st = stateOf(i)
        return (
          <li key={i} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden className="text-slate-400">→</span>}
            <span className={`rounded-xl border px-3 py-1.5 ${cls[st]}`}>
              <span className="block text-xs opacity-75">{APPROVAL_STEP_LABEL[s.kind]}{mark[st] && ` ・${mark[st]}`}</span>
              {stepWho(s, employees)}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
