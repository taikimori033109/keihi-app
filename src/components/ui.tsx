// ============================================================
// 画面の共通部品(状態の札・ボタン・お知らせ)
// ============================================================
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { EXPENSE_STATUS_LABEL, type ExpenseStatus } from '@/domain/expense'

const STATUS_CLASS: Record<ExpenseStatus, string> = {
  draft: 'bg-slate-100 text-slate-700',
  pending: 'bg-sky-100 text-sky-800',
  returned: 'bg-amber-100 text-amber-900',
  approved: 'bg-emerald-100 text-emerald-800',
}

export function StatusBadge({ status }: { status: ExpenseStatus }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLASS[status]}`}>{EXPENSE_STATUS_LABEL[status]}</span>
}

type Variant = 'primary' | 'secondary' | 'danger'
const VARIANT: Record<Variant, string> = {
  primary: 'bg-slate-900 text-white hover:bg-slate-700',
  secondary: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50',
  danger: 'border border-red-300 bg-white text-red-700 hover:bg-red-50',
}

export function Button({ variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" {...props} className={`rounded-md px-4 py-2 text-sm font-medium disabled:opacity-50 ${VARIANT[variant]} ${className}`} />
}

export function Notice({ kind, children }: { kind: 'ok' | 'error' | 'info'; children: ReactNode }) {
  const cls = kind === 'error' ? 'bg-red-50 text-red-700' : kind === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-sky-50 text-sky-900'
  return <p role={kind === 'error' ? 'alert' : 'status'} className={`rounded-md px-3 py-2 text-sm ${cls}`}>{children}</p>
}

/** 枠。tour はガイドツアーで目立たせるときの名前(data-tour) */
export function Card({ title, children, actions, tour }: { title?: string; children: ReactNode; actions?: ReactNode; tour?: string }) {
  return (
    <section data-tour={tour} className="rounded-lg border border-slate-200 bg-white p-5">
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="font-semibold text-slate-900">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  )
}
