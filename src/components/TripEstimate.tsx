// ============================================================
// 出張の概算(交通費の見込み・日当・宿泊費・合計)の表示
// ============================================================
import { tripEstimate, type TravelPolicy, type TripInput } from '@/domain/travel'
import { yen } from './format'

export function TripEstimateView({ input, policy, gradeId }: { input: TripInput; policy: TravelPolicy; gradeId: string | null }) {
  const e = tripEstimate(input, policy, gradeId)
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      <dt className="text-slate-500">旅費の区分</dt><dd>{e.grade?.label ?? '—'}</dd>
      <dt className="text-slate-500">日数</dt><dd>{e.days === 0 ? '—' : e.isDayTrip ? '日帰り' : `${e.nights} 泊 ${e.days} 日`}</dd>
      <dt className="text-slate-500">交通費(見込み)</dt><dd className="tabular-nums">{yen(e.transport)}</dd>
      <dt className="text-slate-500">日当</dt>
      <dd className="tabular-nums">{yen(e.allowance)}{e.isDayTrip && e.grade && <span className="ml-1 text-xs text-slate-500">(日帰り {policy.dayTripPercent}%)</span>}</dd>
      <dt className="text-slate-500">宿泊費(定額)</dt><dd className="tabular-nums">{yen(e.lodging)}</dd>
      <dt className="text-slate-500">概算の合計</dt><dd className="font-medium tabular-nums">{yen(e.total)}</dd>
    </dl>
  )
}
