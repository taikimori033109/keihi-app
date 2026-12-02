// ============================================================
// 出張: 旅費規程(役職の区分ごとの日当・宿泊費)・出張申請・精算の自動の明細
//   国内出張だけを扱う。宿泊費は規程の定額(実費ではない)。日帰りの日当は規程の割合(既定 50%)
//   出張申請の承認は立替経費と同じ流れ(src/domain/approval.ts)。精算は「出張に結びついた立替経費」として申請する
// ============================================================
import { startApproval, type Approvable } from './approval'
import type { ExpenseLine } from './expense'
import type { CompanySettings, Employee } from './types'

/** 旅費の区分(役員・管理職・一般など)と、1 日あたりの日当・1 泊あたりの宿泊費(円) */
export interface TravelGrade {
  id: string
  label: string
  dailyAllowance: number
  lodging: number
}

export interface TravelPolicy {
  grades: TravelGrade[]
  /** 日帰りのときの日当の割合(%) */
  dayTripPercent: number
}

export const DEFAULT_TRAVEL_POLICY: TravelPolicy = {
  grades: [
    { id: 'executive', label: '役員', dailyAllowance: 4_000, lodging: 14_000 },
    { id: 'manager', label: '管理職', dailyAllowance: 3_000, lodging: 12_000 },
    { id: 'general', label: '一般', dailyAllowance: 2_000, lodging: 10_000 },
  ],
  dayTripPercent: 50,
}

/** 区分が見つからないときに使う区分(一覧の最後。ふつうは「一般」) */
export function gradeOf(policy: TravelPolicy, gradeId: string | null): TravelGrade | null {
  return policy.grades.find((g) => g.id === gradeId) ?? policy.grades.at(-1) ?? null
}

export interface Trip extends Approvable {
  id: string
  /** 行き先(例: 大阪) */
  destination: string
  /** 目的 */
  purpose: string
  /** 出発日・帰着日(YYYY-MM-DD) */
  startDate: string
  endDate: string
  /** 交通費の見込み(円。往復の合計) */
  transportEstimate: number
  createdAt: string
  updatedAt: string
}

export type TripInput = Pick<Trip, 'destination' | 'purpose' | 'startDate' | 'endDate' | 'transportEstimate'>

/** 1 回の出張の日数の上限 */
export const MAX_TRIP_DAYS = 31

const DATE = /^\d{4}-\d{2}-\d{2}$/
const dayNumber = (ymd: string): number => {
  const [y, m, d] = ymd.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86_400_000
}

/** 日数(出発日と帰着日を含む)。日付が正しくない・帰着が出発より前なら 0 */
export function tripDays(startDate: string, endDate: string): number {
  if (!DATE.test(startDate) || !DATE.test(endDate)) return 0
  const days = dayNumber(endDate) - dayNumber(startDate) + 1
  return Number.isFinite(days) && days >= 1 ? days : 0
}

export interface TravelAllowance {
  grade: TravelGrade | null
  days: number
  nights: number
  isDayTrip: boolean
  /** 日当の合計(日帰りは割合をかけて切り捨て) */
  allowance: number
  /** 宿泊費の合計(泊数 × 定額) */
  lodging: number
}

/** 日当と宿泊費(旅費規程で決まる分) */
export function travelAllowance(policy: TravelPolicy, gradeId: string | null, startDate: string, endDate: string): TravelAllowance {
  const grade = gradeOf(policy, gradeId)
  const days = tripDays(startDate, endDate)
  const nights = Math.max(0, days - 1)
  const isDayTrip = days === 1
  if (!grade || days === 0) return { grade, days, nights, isDayTrip, allowance: 0, lodging: 0 }
  const allowance = isDayTrip ? Math.floor((grade.dailyAllowance * policy.dayTripPercent) / 100) : grade.dailyAllowance * days
  return { grade, days, nights, isDayTrip, allowance, lodging: grade.lodging * nights }
}

/** 出張申請の概算(交通費の見込み + 日当 + 宿泊費)。承認経路はこの合計で決まる */
export function tripEstimate(trip: TripInput, policy: TravelPolicy, gradeId: string | null): TravelAllowance & { transport: number; total: number } {
  const a = travelAllowance(policy, gradeId, trip.startDate, trip.endDate)
  const transport = Number.isInteger(trip.transportEstimate) && trip.transportEstimate > 0 ? trip.transportEstimate : 0
  return { ...a, transport, total: transport + a.allowance + a.lodging }
}

export interface TripInputError { field: keyof TripInput; message: string }

/** 出張申請の入力の確認。問題が無ければ空の配列(出発日は未来でもよい: 事前の申請なので) */
export function validateTripInput(input: TripInput): TripInputError[] {
  const errors: TripInputError[] = []
  if (!input.destination.trim()) errors.push({ field: 'destination', message: '行き先を入れてください' })
  if (!input.purpose.trim()) errors.push({ field: 'purpose', message: '目的を入れてください' })
  if (!DATE.test(input.startDate)) errors.push({ field: 'startDate', message: '出発日を入れてください' })
  if (!DATE.test(input.endDate)) errors.push({ field: 'endDate', message: '帰着日を入れてください' })
  else if (DATE.test(input.startDate)) {
    const days = tripDays(input.startDate, input.endDate)
    if (days === 0) errors.push({ field: 'endDate', message: '帰着日は出発日と同じか、あとの日にしてください' })
    else if (days > MAX_TRIP_DAYS) errors.push({ field: 'endDate', message: `1 回の出張は ${MAX_TRIP_DAYS} 日までです` })
  }
  if (!Number.isInteger(input.transportEstimate) || input.transportEstimate < 0 || input.transportEstimate > 10_000_000) {
    errors.push({ field: 'transportEstimate', message: '交通費の見込みは 0 円以上の整数で入れてください' })
  }
  return errors
}

/**
 * 精算の自動の明細(日当・宿泊費)。旅費規程で決まるので、申請者は直せない
 *   日付は出発日。登録番号は無い(出張旅費等の特例で、帳簿だけで控除できる)
 */
export function settlementAutoLines(trip: Trip, policy: TravelPolicy, gradeId: string | null, newId: () => string): ExpenseLine[] {
  const a = travelAllowance(policy, gradeId, trip.startDate, trip.endDate)
  const lines: ExpenseLine[] = []
  if (a.allowance > 0) {
    lines.push({
      id: newId(), date: trip.startDate, category: 'dailyAllowance', payee: `旅費規程(${a.grade?.label ?? ''})`,
      memo: a.isDayTrip ? `日帰り(日当の ${policy.dayTripPercent}%)` : `${a.days} 日 × ${a.grade!.dailyAllowance.toLocaleString('ja-JP')} 円`,
      amount: a.allowance, taxCategory: 'standard10', invoiceNumber: null, receiptIds: [], cardId: null,
    })
  }
  if (a.lodging > 0) {
    lines.push({
      id: newId(), date: trip.startDate, category: 'lodging', payee: `旅費規程(${a.grade?.label ?? ''})`,
      memo: `${a.nights} 泊 × ${a.grade!.lodging.toLocaleString('ja-JP')} 円`,
      amount: a.lodging, taxCategory: 'standard10', invoiceNumber: null, receiptIds: [], cardId: null,
    })
  }
  return lines
}

export interface PolicyError { message: string }

/** 旅費規程の確認(会社の設定の画面) */
export function validateTravelPolicy(p: TravelPolicy): PolicyError[] {
  const errors: PolicyError[] = []
  if (p.grades.length === 0) errors.push({ message: '旅費の区分が 1 つもありません' })
  for (const g of p.grades) {
    if (!g.label.trim()) errors.push({ message: '区分の名前を入れてください' })
    for (const [v, name] of [[g.dailyAllowance, '日当'], [g.lodging, '宿泊費']] as const) {
      if (!Number.isInteger(v) || v < 0 || v > 1_000_000) errors.push({ message: `${g.label || '区分'}の${name}は 0〜100 万円の整数で入れてください` })
    }
  }
  if (!Number.isInteger(p.dayTripPercent) || p.dayTripPercent < 0 || p.dayTripPercent > 100) errors.push({ message: '日帰りの日当の割合は 0〜100 の整数で入れてください' })
  return errors
}

/** 出張を申請する。経路は概算の合計で決まる */
export function submitTrip(trip: Trip, actor: Employee, employees: readonly Employee[], settings: CompanySettings, now: Date): Trip {
  const total = tripEstimate(trip, settings.travel, actor.travelGradeId).total
  return startApproval(trip, actor, employees, settings, total, now, validateTripInput(trip))
}

/** 精算を始められるか(承認済みの出張で、まだ精算が無い・本人) */
export function canStartSettlement(trip: Trip, actor: Employee, settlements: readonly { tripId: string | null }[]): boolean {
  return trip.status === 'approved' && trip.applicantId === actor.id && !settlements.some((x) => x.tripId === trip.id)
}
