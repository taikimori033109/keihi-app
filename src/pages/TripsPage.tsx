// ============================================================
// 出張: 自分の出張申請の一覧
// ============================================================
import { Link } from 'react-router'
import { useApp } from '@/app/AppState'
import { TripTable } from '@/components/TripTable'
import { Card } from '@/components/ui'

export default function TripsPage() {
  const { view, me } = useApp()
  const mine = view.trips.filter((t) => t.applicantId === me.id)
  const settled = new Set(view.expenses.flatMap((x) => (x.tripId ? [x.tripId] : [])))
  const toSettle = mine.filter((t) => t.status === 'approved' && !settled.has(t.id))
  const returned = mine.filter((t) => t.status === 'returned')
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="page-title">出張</h1>
        <Link to="/trips/new" className="btn-primary">出張を申請する</Link>
      </div>
      {toSettle.length > 0 && (
        <p role="status" className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2.5 text-sm text-indigo-900">承認済みで、まだ精算していない出張が {toSettle.length} 件あります。出張から戻ったら精算してください。</p>
      )}
      {returned.length > 0 && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">差し戻された出張申請が {returned.length} 件あります。</p>
      )}
      <Card title={`${me.name} さんの出張`}>
        <TripTable trips={mine} employees={view.employees} settledIds={settled} empty="まだ出張の申請はありません" />
      </Card>
      <p className="text-xs text-slate-500">先に出張を申請し、承認されてから出かけます。戻ったら、出張の画面から精算します(日当・宿泊費は旅費規程で自動で入ります)。</p>
    </div>
  )
}
