// ============================================================
// インボイス制度と消費税の計算(src/domain/invoice.ts)
// ============================================================
import { describe, expect, it } from 'vitest'
import { deductionOf, isValidInvoiceNumber, normalizeInvoiceNumber, taxIncluded, transitionalPercent, type DeductionInput } from '@/domain/invoice'

const base: DeductionInput = {
  date: '2026-11-30', amount: 11_000, taxCategory: 'standard10', invoiceNumber: null, isPublicTransport: false, smallAmountSpecial: false,
}

describe('税込金額に含まれる消費税額', () => {
  it('10% と 8% は税込から割り戻し、端数は切り捨て。対象外・0 円は 0', () => {
    expect(taxIncluded(11_000, 'standard10')).toBe(1_000)
    expect(taxIncluded(10_800, 'reduced8')).toBe(800)
    expect(taxIncluded(1_234, 'standard10')).toBe(112) // 112.18…
    expect(taxIncluded(5_000, 'none')).toBe(0)
    expect(taxIncluded(0, 'standard10')).toBe(0)
  })
})

describe('登録番号', () => {
  it('T と 13 桁の数字なら正しい。全角・空白・ハイフン・小文字の t は整えてから見る', () => {
    expect(isValidInvoiceNumber('T0000000000017')).toBe(true)
    expect(normalizeInvoiceNumber('ｔ００００ ００００-０００１７')).toBe('T0000000000017')
    expect(isValidInvoiceNumber('ｔ００００ ００００-０００１７')).toBe(true)
  })
  it('桁が違う・T が無い・数字以外は正しくない', () => {
    for (const bad of ['', 'T000000000001', 'T00000000000174', '0000000000017', 'X0000000000017', 'T00000000000AB']) {
      expect(isValidInvoiceNumber(bad), bad).toBe(false)
    }
  })
})

describe('経過措置の割合', () => {
  it('期間の境目で 80 → 70 → 50 → 30 → 0', () => {
    expect(transitionalPercent('2023-09-30')).toBe(0)
    expect(transitionalPercent('2023-10-01')).toBe(80)
    expect(transitionalPercent('2026-09-30')).toBe(80)
    expect(transitionalPercent('2026-10-01')).toBe(70)
    expect(transitionalPercent('2028-09-30')).toBe(70)
    expect(transitionalPercent('2028-10-01')).toBe(50)
    expect(transitionalPercent('2030-09-30')).toBe(50)
    expect(transitionalPercent('2030-10-01')).toBe(30)
    expect(transitionalPercent('2031-09-30')).toBe(30)
    expect(transitionalPercent('2031-10-01')).toBe(0)
  })
})

describe('仕入税額控除', () => {
  it('登録番号があれば適格請求書として 100%', () => {
    expect(deductionOf({ ...base, invoiceNumber: 'T0000000000017' })).toEqual({ basis: 'qualified', percent: 100, tax: 1_000, deductible: 1_000 })
  })
  it('登録番号の形が正しくなければ、無いのと同じ(経過措置)', () => {
    expect(deductionOf({ ...base, invoiceNumber: 'T123' }).basis).toBe('transitional')
  })
  it('登録番号が無ければ経過措置。2026-10 以降は 70%、それより前は 80%', () => {
    expect(deductionOf(base)).toEqual({ basis: 'transitional', percent: 70, tax: 1_000, deductible: 700 })
    expect(deductionOf({ ...base, date: '2026-09-30' })).toEqual({ basis: 'transitional', percent: 80, tax: 1_000, deductible: 800 })
  })
  it('経過措置が終わったあとは控除できない', () => {
    expect(deductionOf({ ...base, date: '2031-10-01' })).toEqual({ basis: 'none', percent: 0, tax: 1_000, deductible: 0 })
  })
  it('控除できる額は切り捨て', () => {
    expect(deductionOf({ ...base, amount: 1_234 })).toMatchObject({ tax: 112, percent: 70, deductible: 78 }) // 78.4
  })
  it('公共交通機関は 3 万円未満なら登録番号なしで 100%。3 万円ちょうどからは経過措置', () => {
    const train = { ...base, isPublicTransport: true }
    expect(deductionOf({ ...train, amount: 29_999 }).basis).toBe('publicTransport')
    expect(deductionOf({ ...train, amount: 30_000 }).basis).toBe('transitional')
  })
  it('少額特例: 対象の会社で 1 万円未満・期限内なら 100%。1 万円ちょうど・期限後・対象外の会社は経過措置', () => {
    const small = { ...base, amount: 9_999, smallAmountSpecial: true }
    expect(deductionOf(small).basis).toBe('smallAmount')
    expect(deductionOf({ ...small, date: '2029-09-30' }).basis).toBe('smallAmount')
    expect(deductionOf({ ...small, amount: 10_000 }).basis).toBe('transitional')
    expect(deductionOf({ ...small, date: '2029-10-01' }).basis).toBe('transitional')
    expect(deductionOf({ ...small, smallAmountSpecial: false }).basis).toBe('transitional')
  })
  it('税がかからない取引は、登録番号があっても控除なし', () => {
    expect(deductionOf({ ...base, taxCategory: 'none', invoiceNumber: 'T0000000000017' })).toEqual({ basis: 'notTaxable', percent: 0, tax: 0, deductible: 0 })
  })
  it('軽減税率 8% でも同じ割合で控除する', () => {
    expect(deductionOf({ ...base, amount: 10_800, taxCategory: 'reduced8' })).toEqual({ basis: 'transitional', percent: 70, tax: 800, deductible: 560 })
  })
})
