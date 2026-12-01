// ============================================================
// 出張申請の一覧の表(自分の出張・承認待ち・会社の全出張で共通)
// ============================================================
import { Link } from 'react-router'
import type { Trip } from '@/domain/travel'
import type { Employee } from '@/domain/types'
import { StatusBadge } from './ui'
import { ymd } from './format'

export function TripTable({ trips, employees, showApplicant = false, settledIds, empty }: {
  trips: readonly Trip[]
  employees: readonly Employee[]
  showApplicant?: boolean
  /** 精算を始めた出張の ID(「精算あり」と出す) */
  settledIds?: ReadonlySet<string>
  empty: string
}) {
  if (trips.length === 0) return <p className="text-sm text-slate-500">{empty}</p>
  const nameOf = (id: string) => employees.find((e) => e.id === id)?.name ?? '(不明)'
  const period = (t: Trip) => (t.startDate === t.endDate ? ymd(t.startDate) : `${ymd(t.startDate)}〜${ymd(t.endDate).slice(5)}`)
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-slate-500">
          <tr className="border-b border-slate-200">
            <th className="py-2 pr-3 font-medium">期間</th>
            {showApplicant && <th className="py-2 pr-3 font-medium">申請者</th>}
            <th className="py-2 pr-3 font-medium">行き先・目的</th>
            <th className="py-2 font-medium">状態</th>
          </tr>
        </thead>
        <tbody>
          {[...trips].sort((a, b) => b.startDate.localeCompare(a.startDate) || b.updatedAt.localeCompare(a.updatedAt)).map((t) => (
            <tr key={t.id} className="border-b border-slate-100 last:border-0">
              <td className="py-2 pr-3 whitespace-nowrap">{period(t)}</td>
              {showApplicant && <td className="py-2 pr-3 whitespace-nowrap">{nameOf(t.applicantId)}</td>}
              <td className="py-2 pr-3">
                <Link to={`/trips/${t.id}`} className="font-medium text-sky-700 hover:underline">{t.destination || '(行き先なし)'}</Link>
                <span className="block text-xs text-slate-500">{t.purpose}</span>
              </td>
              <td className="py-2 whitespace-nowrap">
                <StatusBadge status={t.status} />
                {settledIds?.has(t.id) && <span className="ml-1 text-xs text-slate-500">精算あり</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
