// ============================================================
// 立替経費の一覧の表(自分の申請・承認待ち・会社の全申請で共通)
// ============================================================
import { Link } from 'react-router'
import { categoryOf, type Expense } from '@/domain/expense'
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
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-slate-500">
          <tr className="border-b border-slate-200">
            <th className="py-2 pr-3 font-medium">支払日</th>
            {showApplicant && <th className="py-2 pr-3 font-medium">申請者</th>}
            <th className="py-2 pr-3 font-medium">種類</th>
            <th className="py-2 pr-3 font-medium">支払先・目的</th>
            <th className="py-2 pr-3 text-right font-medium">金額</th>
            <th className="py-2 font-medium">状態</th>
          </tr>
        </thead>
        <tbody>
          {[...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt)).map((x) => (
            <tr key={x.id} className="border-b border-slate-100 last:border-0">
              <td className="py-2 pr-3 whitespace-nowrap">{ymd(x.date)}</td>
              {showApplicant && <td className="py-2 pr-3 whitespace-nowrap">{nameOf(x.applicantId)}</td>}
              <td className="py-2 pr-3 whitespace-nowrap">{categoryOf(x.category).label}</td>
              <td className="py-2 pr-3">
                <Link to={`/expenses/${x.id}`} className="font-medium text-sky-700 hover:underline">{x.payee || '(支払先なし)'}</Link>
                <span className="block text-xs text-slate-500">{x.purpose}</span>
              </td>
              <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">{yen(x.amount)}</td>
              <td className="py-2"><StatusBadge status={x.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
