// ============================================================
// 承認: 自分の番の申請。経理の担当には、会社の全申請も出す
// ============================================================
import { useApp } from '@/app/AppState'
import { ExpenseTable } from '@/components/ExpenseTable'
import { Card } from '@/components/ui'
import { isMyTurn } from '@/domain/approval'

export default function ApprovalsPage() {
  const { view, me } = useApp()
  const myTurn = view.expenses.filter((x) => isMyTurn(x, me, view.employees))
  const submitted = view.expenses.filter((x) => x.status !== 'draft')
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">承認</h1>
      <Card title={`あなたの番(${myTurn.length} 件)`}>
        <ExpenseTable expenses={myTurn} employees={view.employees} showApplicant empty="いま承認する申請はありません" />
      </Card>
      {me.isAccounting && (
        <Card title="会社の申請(下書きを除く)">
          <ExpenseTable expenses={submitted} employees={view.employees} showApplicant empty="申請はありません" />
        </Card>
      )}
    </div>
  )
}
