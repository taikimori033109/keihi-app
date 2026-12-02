// ============================================================
// 出張(src/domain/travel.ts): 日数・日当と宿泊費・概算・入力の確認・申請・精算の自動の明細・旅費規程の確認
// ============================================================
import { describe, expect, it } from 'vitest'
import { approve } from '@/domain/approval'
import { DEFAULT_ACCOUNT_SETTINGS } from '@/domain/accounts'
import { deductionOf } from '@/domain/invoice'
import { expenseDeduction, validateExpenseInput, type Expense } from '@/domain/expense'
import {
  canStartSettlement, DEFAULT_TRAVEL_POLICY, gradeOf, settlementAutoLines, submitTrip, travelAllowance, tripDays, tripEstimate,
  validateTravelPolicy, validateTripInput, type Trip, type TripInput,
} from '@/domain/travel'
import type { CompanySettings, Employee } from '@/domain/types'
import { seedData } from '@/data/seed'

const policy = DEFAULT_TRAVEL_POLICY // 役員 4,000/14,000・管理職 3,000/12,000・一般 2,000/10,000・日帰り 50%
const employees = seedData().employees
const byId = (id: string): Employee => employees.find((e) => e.id === id)!
const settings: CompanySettings = { upperApprovalThreshold: 50_000, smallAmountSpecial: true, travel: policy, accounts: DEFAULT_ACCOUNT_SETTINGS }
const now = new Date('2026-11-30T10:00:00+09:00')

const input: TripInput = { destination: '大阪', purpose: '商談', startDate: '2026-12-01', endDate: '2026-12-03', transportEstimate: 29_000 }
const trip = (over: Partial<Trip> = {}): Trip => ({
  id: 't-1', companyId: 'c-mihon', applicantId: 'e-m-sales-1', ...input,
  status: 'draft', route: [], currentStep: 0, history: [], createdAt: now.toISOString(), updatedAt: now.toISOString(), ...over,
})

describe('日数', () => {
  it('出発日と帰着日を含めて数える。月・年をまたいでも数える', () => {
    expect(tripDays('2026-12-01', '2026-12-01')).toBe(1)
    expect(tripDays('2026-12-01', '2026-12-03')).toBe(3)
    expect(tripDays('2026-11-30', '2026-12-01')).toBe(2)
    expect(tripDays('2026-12-31', '2027-01-02')).toBe(3)
    expect(tripDays('2028-02-28', '2028-03-01')).toBe(3) // うるう年
  })
  it('帰着が出発より前・日付が正しくなければ 0', () => {
    expect(tripDays('2026-12-03', '2026-12-01')).toBe(0)
    expect(tripDays('', '2026-12-01')).toBe(0)
  })
})

describe('日当と宿泊費', () => {
  it('2 泊 3 日・一般: 日当 2,000 × 3 日、宿泊 10,000 × 2 泊', () => {
    expect(travelAllowance(policy, 'general', '2026-12-01', '2026-12-03')).toMatchObject({ days: 3, nights: 2, isDayTrip: false, allowance: 6_000, lodging: 20_000 })
  })
  it('区分で金額が変わる(役員)', () => {
    expect(travelAllowance(policy, 'executive', '2026-12-01', '2026-12-02')).toMatchObject({ allowance: 8_000, lodging: 14_000 })
  })
  it('日帰りは日当を規程の割合にし(切り捨て)、宿泊費は無い', () => {
    expect(travelAllowance(policy, 'manager', '2026-12-01', '2026-12-01')).toMatchObject({ isDayTrip: true, allowance: 1_500, lodging: 0 })
    expect(travelAllowance({ ...policy, dayTripPercent: 33 }, 'manager', '2026-12-01', '2026-12-01').allowance).toBe(990)
    expect(travelAllowance({ ...policy, dayTripPercent: 0 }, 'manager', '2026-12-01', '2026-12-01').allowance).toBe(0)
  })
  it('区分が無い・見つからないときは、規程の最後の区分', () => {
    expect(gradeOf(policy, null)?.id).toBe('general')
    expect(gradeOf(policy, 'nope')?.id).toBe('general')
    expect(gradeOf({ ...policy, grades: [] }, null)).toBeNull()
  })
  it('日付が正しくなければ 0 円', () => {
    expect(travelAllowance(policy, 'general', '2026-12-03', '2026-12-01')).toMatchObject({ allowance: 0, lodging: 0 })
  })
})

describe('概算', () => {
  it('交通費の見込み + 日当 + 宿泊費', () => {
    expect(tripEstimate(input, policy, 'general')).toMatchObject({ transport: 29_000, allowance: 6_000, lodging: 20_000, total: 55_000 })
  })
  it('交通費の見込みが正しくなければ 0 として数える', () => {
    expect(tripEstimate({ ...input, transportEstimate: -1 }, policy, 'general').transport).toBe(0)
  })
})

describe('出張申請の入力の確認', () => {
  it('問題が無ければ空(出発日は未来でもよい)', () => {
    expect(validateTripInput({ ...input, startDate: '2099-01-01', endDate: '2099-01-02' })).toEqual([])
  })
  it('空の行き先と目的・日付なし・帰着が先・長すぎる・交通費の見込みが正しくない', () => {
    const fields = (over: Partial<TripInput>) => validateTripInput({ ...input, ...over }).map((e) => e.field)
    expect(fields({ destination: ' ', purpose: '' })).toEqual(['destination', 'purpose'])
    expect(fields({ startDate: '' })).toEqual(['startDate'])
    expect(fields({ endDate: '' })).toEqual(['endDate'])
    expect(fields({ endDate: '2026-11-30' })).toEqual(['endDate'])
    expect(fields({ endDate: '2027-01-01' })).toEqual(['endDate']) // 32 日
    expect(fields({ transportEstimate: 1.5 })).toEqual(['transportEstimate'])
    expect(fields({ transportEstimate: -1 })).toEqual(['transportEstimate'])
  })
})

describe('出張の申請', () => {
  it('経路は概算の合計で決まる(55,000 円なので上長の上長も入る)', () => {
    const t = submitTrip(trip(), byId('e-m-sales-1'), employees, settings, now)
    expect(t.status).toBe('pending')
    expect(t.route.map((s) => s.kind)).toEqual(['manager', 'upperManager', 'accounting'])
  })
  it('日帰りで小さければ、上長 → 経理', () => {
    const t = submitTrip(trip({ endDate: '2026-12-01', transportEstimate: 10_000 }), byId('e-m-sales-1'), employees, settings, now)
    expect(t.route.map((s) => s.kind)).toEqual(['manager', 'accounting'])
  })
  it('入力に問題があれば申請できない', () => {
    expect(() => submitTrip(trip({ destination: '' }), byId('e-m-sales-1'), employees, settings, now)).toThrow('行き先を入れてください')
  })
})

describe('精算', () => {
  const approved = () => {
    let t = submitTrip(trip(), byId('e-m-sales-1'), employees, settings, now)
    for (const id of ['e-m-sales-mgr', 'e-m-ceo', 'e-m-acc']) t = approve(t, byId(id), employees, now)
    return t
  }
  it('承認済みの自分の出張だけ、1 回だけ精算を始められる', () => {
    const t = approved()
    expect(t.status).toBe('approved')
    expect(canStartSettlement(t, byId('e-m-sales-1'), [])).toBe(true)
    expect(canStartSettlement(t, byId('e-m-sales-2'), [])).toBe(false)
    expect(canStartSettlement(t, byId('e-m-sales-1'), [{ tripId: 't-1' }])).toBe(false)
    expect(canStartSettlement(trip(), byId('e-m-sales-1'), [])).toBe(false)
  })
  it('自動の明細: 日当と宿泊費。日帰りは日当だけ', () => {
    let n = 0
    const lines = settlementAutoLines(approved(), policy, 'general', () => `l${++n}`)
    expect(lines.map((l) => [l.id, l.category, l.amount, l.memo])).toEqual([
      ['l1', 'dailyAllowance', 6_000, '3 日 × 2,000 円'],
      ['l2', 'lodging', 20_000, '2 泊 × 10,000 円'],
    ])
    expect(settlementAutoLines(trip({ endDate: '2026-12-01' }), policy, 'general', () => 'x').map((l) => l.category)).toEqual(['dailyAllowance'])
    expect(settlementAutoLines(trip({ endDate: '2026-12-01' }), { ...policy, dayTripPercent: 0 }, 'general', () => 'x')).toEqual([])
  })
  it('日当・宿泊費は出張旅費等の特例で、登録番号が無くても全額を控除する', () => {
    const lines = settlementAutoLines(approved(), policy, 'general', () => 'l')
    const d = expenseDeduction({ lines }, settings)
    expect(d.lines.map((x) => x.basis)).toEqual(['travelAllowance', 'travelAllowance'])
    expect(d.deductible).toBe(d.tax)
    // 税がかからない取引なら特例より先に「対象外」
    expect(deductionOf({ date: '2026-12-01', amount: 1_000, taxCategory: 'none', invoiceNumber: null, isPublicTransport: false, isTravelAllowance: true, smallAmountSpecial: false }).basis).toBe('notTaxable')
  })
  it('日当・宿泊費の明細は、出張の精算でない立替経費には入れられない', () => {
    const lines = settlementAutoLines(approved(), policy, 'general', () => 'l')
    const x: Pick<Expense, 'title' | 'lines' | 'tripId'> = { title: '精算', lines, tripId: null }
    expect(validateExpenseInput(x, '2026-12-31').map((e) => e.field)).toEqual(['lines', 'lines'])
    expect(validateExpenseInput({ ...x, tripId: 't-1' }, '2026-12-31')).toEqual([])
  })
})

describe('旅費規程の確認', () => {
  it('既定の規程は正しい', () => {
    expect(validateTravelPolicy(policy)).toEqual([])
  })
  it('区分が無い・名前が空・金額が正しくない・割合が範囲外', () => {
    expect(validateTravelPolicy({ ...policy, grades: [] })).toHaveLength(1)
    expect(validateTravelPolicy({ ...policy, grades: [{ id: 'g', label: ' ', dailyAllowance: 1, lodging: 1 }] })).toHaveLength(1)
    expect(validateTravelPolicy({ ...policy, grades: [{ id: 'g', label: 'g', dailyAllowance: -1, lodging: Number.NaN }] })).toHaveLength(2)
    expect(validateTravelPolicy({ ...policy, dayTripPercent: 101 })).toHaveLength(1)
  })
})
