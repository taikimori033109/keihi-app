// ============================================================
// 画面の共通部品(状態の札・ボタン・お知らせ)
// ============================================================
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { EXPENSE_STATUS_LABEL, type ExpenseStatus } from '@/domain/expense'

const STATUS_CLASS: Record<ExpenseStatus, string> = {
  draft: 'bg-slate-100 text-slate-600 ring-slate-200',
  pending: 'bg-amber-50 text-amber-700 ring-amber-200',
  returned: 'bg-rose-50 text-rose-700 ring-rose-200',
  approved: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
}
const STATUS_DOT: Record<ExpenseStatus, string> = {
  draft: 'bg-slate-400',
  pending: 'bg-amber-500',
  returned: 'bg-rose-500',
  approved: 'bg-emerald-500',
}

export function StatusBadge({ status }: { status: ExpenseStatus }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_CLASS[status]}`}>
      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[status]}`} />
      {EXPENSE_STATUS_LABEL[status]}
    </span>
  )
}

type Variant = 'primary' | 'secondary' | 'danger'
const VARIANT: Record<Variant, string> = { primary: 'btn-primary', secondary: 'btn-secondary', danger: 'btn-danger' }

export function Button({ variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" {...props} className={`${VARIANT[variant]} ${className}`} />
}

const NOTICE_CLASS = {
  error: 'border-rose-200 bg-rose-50 text-rose-800 before:bg-rose-500',
  ok: 'border-emerald-200 bg-emerald-50 text-emerald-800 before:bg-emerald-500',
  info: 'border-indigo-200 bg-indigo-50 text-indigo-900 before:bg-indigo-500',
}

export function Notice({ kind, children }: { kind: 'ok' | 'error' | 'info'; children: ReactNode }) {
  return (
    <p role={kind === 'error' ? 'alert' : 'status'} className={`relative overflow-hidden rounded-xl border py-2.5 pr-3 pl-5 text-sm before:absolute before:inset-y-0 before:left-0 before:w-1 ${NOTICE_CLASS[kind]}`}>
      {children}
    </p>
  )
}

/** 枠。tour はガイドツアーで目立たせるときの名前(data-tour) */
export function Card({ title, children, actions, tour }: { title?: string; children: ReactNode; actions?: ReactNode; tour?: string }) {
  return (
    <section data-tour={tour} className="card">
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && (
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <span aria-hidden className="h-4 w-1 rounded-full bg-gradient-to-b from-indigo-500 to-violet-500" />
              {title}
            </h2>
          )}
          {actions}
        </div>
      )}
      {children}
    </section>
  )
}
