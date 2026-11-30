// ============================================================
// 立替経費の一覧の表(自分の申請・承認待ち・会社の全申請で共通)
// ============================================================
import { Link } from 'react-router'
import { categoryOf, expenseDateRange, expenseTotal, type Expense } from '@/domain/expense'
import type { Employee } from '@/domain/types'
import { StatusBadge } from './ui'
import { yen, ymd } from './format'

export function ExpenseTable({ expenses, employees, showApplicant = false, empty }: {
  expenses: readonly Expense[]
  employees: readonly Employee[]
  showApplicant?: boolean
  empty: string
}) {
  if (expenses.length === 0) return <p className="text-sm text-slate-500">{empty}</p>
  const nameOf = (id: string) => employees.find((e) => e.id === id)?.name ?? '(不明)'
  const dates = (x: Expense) => {
    const r = expenseDateRange(x)
    return !r ? '—' : r.from === r.to ? ymd(r.from) : `${ymd(r.from)}〜${ymd(r.to).slice(5)}`
  }
  const kinds = (x: Expense) => [...new Set(x.lines.map((l) => categoryOf(l.category).label))].join('・') || '—'
  const lastDate = (x: Expense) => expenseDateRange(x)?.to ?? ''
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-slate-500">
          <tr className="border-b border-slate-200">
            <th className="py-2 pr-3 font-medium">支払日</th>
            {showApplicant && <th className="py-2 pr-3 font-medium">申請者</th>}
            <th className="py-2 pr-3 font-medium">種類</th>
            <th className="py-2 pr-3 font-medium">目的・明細</th>
            <th className="py-2 pr-3 text-right font-medium">金額</th>
            <th className="py-2 font-medium">状態</th>
          </tr>
        </thead>
        <tbody>
          {[...expenses].sort((a, b) => lastDate(b).localeCompare(lastDate(a)) || b.updatedAt.localeCompare(a.updatedAt)).map((x) => (
            <tr key={x.id} className="border-b border-slate-100 last:border-0">
              <td className="py-2 pr-3 whitespace-nowrap">{dates(x)}</td>
              {showApplicant && <td className="py-2 pr-3 whitespace-nowrap">{nameOf(x.applicantId)}</td>}
              <td className="py-2 pr-3">{kinds(x)}</td>
              <td className="py-2 pr-3">
                <Link to={`/expenses/${x.id}`} className="font-medium text-sky-700 hover:underline">{x.title || '(件名なし)'}</Link>
                <span className="block text-xs text-slate-500">{x.lines.map((l) => l.payee).filter(Boolean).join('・')}{x.lines.length > 1 && `(明細 ${x.lines.length} 件)`}</span>
              </td>
              <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">{yen(expenseTotal(x))}</td>
              <td className="py-2"><StatusBadge status={x.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
