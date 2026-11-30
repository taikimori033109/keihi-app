// ============================================================
// 立替経費: 自分の申請の一覧
// ============================================================
import { Link } from 'react-router'
import { useApp } from '@/app/AppState'
import { ExpenseTable } from '@/components/ExpenseTable'
import { Card } from '@/components/ui'

export default function ExpensesPage() {
  const { view, me } = useApp()
  const mine = view.expenses.filter((x) => x.applicantId === me.id)
  const returned = mine.filter((x) => x.status === 'returned')
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-slate-900">立替経費</h1>
        <Link to="/expenses/new" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">新しく申請する</Link>
      </div>
      {returned.length > 0 && (
        <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">差し戻された申請が {returned.length} 件あります。直して、もう一度申請してください。</p>
      )}
      <Card title={`${me.name} さんの申請`}>
        <ExpenseTable expenses={mine} employees={view.employees} empty="まだ申請はありません" />
      </Card>
    </div>
  )
}
