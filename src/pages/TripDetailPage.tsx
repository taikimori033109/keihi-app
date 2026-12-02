// ============================================================
// 出張申請の詳細: 中身・概算・承認経路・履歴と、立場に合った操作
//   申請者: 直す・申請する・消す(下書き)・取り下げる(承認待ち)・精算する(承認済み)
//   自分の番の人: 承認する・差し戻す
//   精算を始めたら、精算(立替経費)へのリンクと、概算との差を出す
// ============================================================
import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useApp } from '@/app/AppState'
import { ApprovalPanel, HistoryList } from '@/components/ApprovalParts'
import { RouteView } from '@/components/ExpenseFacts'
import { TripEstimateView } from '@/components/TripEstimate'
import { yen, ymd } from '@/components/format'
import { Button, Card, Notice, StatusBadge } from '@/components/ui'
import { buildRoute, isEditable, isMyTurn } from '@/domain/approval'
import { expenseTotal } from '@/domain/expense'
import { canStartSettlement, tripEstimate } from '@/domain/travel'

export default function TripDetailPage() {
  const { id } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { view, me, submitTrip, approveTrip, returnTrip, withdrawTrip, deleteTripDraft, startSettlement } = useApp()
  const t = view.trips.find((x) => x.id === id)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    () => (location.state as { flash?: string } | null)?.flash ? { kind: 'ok', text: (location.state as { flash: string }).flash } : null,
  )
  const [busy, setBusy] = useState(false)

  if (!t) return <Notice kind="error">出張申請が見つかりません(別の会社の申請か、消された申請です)。<Link to="/trips" className="underline">一覧へ</Link></Notice>

  const settings = view.company!.settings
  const applicant = view.employees.find((e) => e.id === t.applicantId)
  const mine = t.applicantId === me.id
  const settlement = view.expenses.find((x) => x.tripId === t.id)
  const estimate = tripEstimate(t, settings.travel, applicant?.travelGradeId ?? null)
  const route = t.status === 'draft' ? buildRoute(applicant ?? me, view.employees, estimate.total, settings) : t.route

  const run = async (fn: () => Promise<void>, ok: string): Promise<boolean> => {
    setBusy(true)
    setMessage(null)
    try {
      await fn()
      setMessage({ kind: 'ok', text: ok })
      return true
    } catch (e) {
      setMessage({ kind: 'error', text: e instanceof Error ? e.message : '操作できませんでした' })
      return false
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!window.confirm('この下書きを消します。よろしいですか？')) return
    if (await run(() => deleteTripDraft(t.id), '消しました')) navigate('/trips')
  }

  const settle = async () => {
    setBusy(true)
    try {
      const expenseId = await startSettlement(t.id)
      navigate(`/expenses/${expenseId}/edit`, { state: { flash: '精算を始めました。交通費などの明細を足して申請してください' } })
    } catch (e) {
      setMessage({ kind: 'error', text: e instanceof Error ? e.message : '精算を始められませんでした' })
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold text-slate-900">出張: {t.destination || '(行き先なし)'}</h1>
        <StatusBadge status={t.status} />
      </div>
      {message && <Notice kind={message.kind}>{message.text}</Notice>}

      {isMyTurn(t, me, view.employees) && (
        <ApprovalPanel
          item={t} me={me} employees={view.employees} busy={busy}
          onApprove={(c) => run(() => approveTrip(t.id, c), '承認しました')}
          onReturn={(c) => run(() => returnTrip(t.id, c), '差し戻しました')}
        />
      )}

      {mine && (isEditable(t) || t.status === 'pending' || canStartSettlement(t, me, view.expenses)) && (
        <div className="flex flex-wrap gap-2">
          {isEditable(t) && <Link to={`/trips/${t.id}/edit`} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">直す</Link>}
          {isEditable(t) && <Button disabled={busy} onClick={() => void run(() => submitTrip(t.id), '出張を申請しました')}>申請する</Button>}
          {t.status === 'draft' && <Button variant="danger" disabled={busy} onClick={() => void remove()}>下書きを消す</Button>}
          {t.status === 'pending' && <Button variant="secondary" disabled={busy} onClick={() => void run(() => withdrawTrip(t.id), '取り下げました(下書きに戻りました)')}>取り下げる</Button>}
          {canStartSettlement(t, me, view.expenses) && <Button disabled={busy} onClick={() => void settle()}>精算する</Button>}
        </div>
      )}

      {settlement && (
        <Card title="精算" tour="trip-settlement">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
            <dt className="text-slate-500">精算の申請</dt>
            <dd><Link to={`/expenses/${settlement.id}`} className="text-sky-700 hover:underline">{settlement.title}</Link> <StatusBadge status={settlement.status} /></dd>
            <dt className="text-slate-500">精算の合計</dt><dd className="tabular-nums">{yen(expenseTotal(settlement))}</dd>
            <dt className="text-slate-500">概算との差</dt><dd className="tabular-nums">{diffText(expenseTotal(settlement) - estimate.total)}</dd>
          </dl>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <Card title="中身">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-slate-500">申請者</dt><dd>{applicant?.name ?? '(不明)'}</dd>
            <dt className="text-slate-500">行き先</dt><dd>{t.destination}</dd>
            <dt className="text-slate-500">目的</dt><dd>{t.purpose}</dd>
            <dt className="text-slate-500">期間</dt><dd>{ymd(t.startDate)} 〜 {ymd(t.endDate)}</dd>
          </dl>
        </Card>
        <div className="space-y-4">
          <Card title="概算"><TripEstimateView input={t} policy={settings.travel} gradeId={applicant?.travelGradeId ?? null} /></Card>
          <Card title="承認経路"><RouteView route={route} expense={t} employees={view.employees} /></Card>
        </div>
      </div>

      <Card title="履歴"><HistoryList item={t} employees={view.employees} /></Card>
      <Link to="/trips" className="inline-block text-sm text-sky-700 hover:underline">← 出張の一覧へ</Link>
    </div>
  )
}

function diffText(diff: number): string {
  if (diff === 0) return '概算どおり'
  return diff > 0 ? `概算より ${yen(diff)} 多い` : `概算より ${yen(-diff)} 少ない`
}
