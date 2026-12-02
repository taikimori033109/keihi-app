// ============================================================
// 立替経費の承認経路と状態の移り変わり(src/domain/approval.ts)
// ============================================================
import { describe, expect, it } from 'vitest'
import { approve, buildRoute, FlowError, isEditable, isMyTurn, isSelfCheck, returnToApplicant, submit, withdraw } from '@/domain/approval'
import { expenseDateRange, expenseDeduction, expenseReceiptIds, expenseTotal, MAX_LINES, validateExpenseInput, type Expense, type ExpenseLine } from '@/domain/expense'
import type { CompanySettings, Employee } from '@/domain/types'
import { seedData } from '@/data/seed'
import { DEFAULT_ACCOUNT_SETTINGS } from '@/domain/accounts'
import { DEFAULT_TRAVEL_POLICY } from '@/domain/travel'

const employees = seedData().employees
const byId = (id: string): Employee => employees.find((e) => e.id === id)!
const settings: CompanySettings = { upperApprovalThreshold: 50_000, smallAmountSpecial: true, travel: DEFAULT_TRAVEL_POLICY, accounts: DEFAULT_ACCOUNT_SETTINGS }
const now = new Date('2026-11-30T10:00:00+09:00')

const line = (amount: number, over: Partial<ExpenseLine> = {}): ExpenseLine => ({
  id: `l-${amount}`, date: '2026-11-28', category: 'meeting', payee: '喫茶ダミー', memo: '', amount, taxCategory: 'standard10',
  invoiceNumber: null, receiptIds: [], cardId: null, ...over,
})

const draft = (applicantId: string, amount = 3_000, over: Partial<Expense> = {}): Expense => ({
  id: 'x-1', companyId: byId(applicantId).companyId, applicantId, title: '打ち合わせ', lines: [line(amount)], tripId: null, journalExportedAt: null, revisions: [],
  status: 'draft', route: [], currentStep: 0, history: [],
  createdAt: now.toISOString(), updatedAt: now.toISOString(), ...over,
})

describe('承認経路', () => {
  it('部員の少額の申請: 上長 → 経理', () => {
    expect(buildRoute(byId('e-m-sales-1'), employees, 49_999, settings)).toEqual([
      { kind: 'manager', approverId: 'e-m-sales-mgr' },
      { kind: 'accounting', approverId: null },
    ])
  })
  it('金額が設定以上なら、上長の上長が入る: 上長 → 上長の上長 → 経理', () => {
    expect(buildRoute(byId('e-m-sales-1'), employees, 50_000, settings)).toEqual([
      { kind: 'manager', approverId: 'e-m-sales-mgr' },
      { kind: 'upperManager', approverId: 'e-m-ceo' },
      { kind: 'accounting', approverId: null },
    ])
  })
  it('上長に上長がいなければ、金額が大きくても上長の上長の段は無い', () => {
    expect(buildRoute(byId('e-m-sales-mgr'), employees, 100_000, settings).map((s) => s.kind)).toEqual(['manager', 'accounting'])
  })
  it('上長がいない人(社長)は経理だけ', () => {
    expect(buildRoute(byId('e-m-ceo'), employees, 100_000, settings)).toEqual([{ kind: 'accounting', approverId: null }])
  })
  it('別の会社の人を上長にしていても、経路には入れない', () => {
    const odd = { ...byId('e-s-staff'), managerId: 'e-m-ceo' }
    expect(buildRoute(odd, employees, 1_000, settings).map((s) => s.kind)).toEqual(['accounting'])
  })
  it('会社の設定の金額で切り替わる', () => {
    expect(buildRoute(byId('e-m-sales-1'), employees, 10_000, { ...settings, upperApprovalThreshold: 10_000 }).map((s) => s.kind))
      .toEqual(['manager', 'upperManager', 'accounting'])
  })
})

describe('申請から承認済みまで', () => {
  it('部員 → 上長 → 経理 で承認済みになる。履歴が残る', () => {
    let x = submit(draft('e-m-sales-1'), byId('e-m-sales-1'), employees, settings, now)
    expect(x.status).toBe('pending')
    expect(isMyTurn(x, byId('e-m-sales-mgr'), employees)).toBe(true)
    expect(isMyTurn(x, byId('e-m-acc'), employees)).toBe(false)
    x = approve(x, byId('e-m-sales-mgr'), employees, now, 'OK')
    expect(x.status).toBe('pending')
    expect(isMyTurn(x, byId('e-m-sales-mgr'), employees)).toBe(false)
    expect(isMyTurn(x, byId('e-m-acc'), employees)).toBe(true)
    x = approve(x, byId('e-m-acc'), employees, now)
    expect(x.status).toBe('approved')
    expect(x.history.map((h) => [h.action, h.actorId, h.stepKind])).toEqual([
      ['submit', 'e-m-sales-1', null],
      ['approve', 'e-m-sales-mgr', 'manager'],
      ['approve', 'e-m-acc', 'accounting'],
    ])
    expect(x.history[1].comment).toBe('OK')
  })

  it('元の申請は変えない(新しい値を返す)', () => {
    const d = draft('e-m-sales-1')
    submit(d, byId('e-m-sales-1'), employees, settings, now)
    expect(d.status).toBe('draft')
    expect(d.history).toEqual([])
  })

  it('番でない人は承認も差し戻しもできない。別の会社の経理もできない', () => {
    const x = submit(draft('e-m-sales-1'), byId('e-m-sales-1'), employees, settings, now)
    expect(() => approve(x, byId('e-m-ceo'), employees, now)).toThrow(FlowError)
    expect(() => returnToApplicant(x, byId('e-m-sales-1'), employees, now, '理由')).toThrow(FlowError)
    const atAccounting = approve(x, byId('e-m-sales-mgr'), employees, now)
    expect(isMyTurn(atAccounting, byId('e-s-rep'), employees)).toBe(false)
  })

  it('経理が申請者のとき、ほかの経理がいなければ自分で確認する(サンプル工房の代表)', () => {
    const x = submit(draft('e-s-rep'), byId('e-s-rep'), employees, settings, now)
    expect(x.route).toEqual([{ kind: 'accounting', approverId: null }])
    expect(isSelfCheck(x, employees)).toBe(true)
    expect(approve(x, byId('e-s-rep'), employees, now).status).toBe('approved')
  })

  it('経理が申請者でも、ほかに経理がいれば自分では確認できない', () => {
    const more = [...employees, { ...byId('e-m-acc'), id: 'e-m-acc-2', name: '追加 経理' }]
    const x = submit(draft('e-m-acc'), byId('e-m-acc'), more, settings, now)
    const atAccounting = approve(x, byId('e-m-ceo'), more, now)
    expect(isSelfCheck(atAccounting, more)).toBe(false)
    expect(isMyTurn(atAccounting, byId('e-m-acc'), more)).toBe(false)
    expect(isMyTurn(atAccounting, more.find((e) => e.id === 'e-m-acc-2')!, more)).toBe(true)
  })
})

describe('差し戻し・取り下げ', () => {
  it('差し戻しには理由が要る。差し戻すと直せるようになり、もう一度申請すると最初の段から', () => {
    let x = submit(draft('e-m-sales-1', 60_000), byId('e-m-sales-1'), employees, settings, now)
    x = approve(x, byId('e-m-sales-mgr'), employees, now)
    expect(() => returnToApplicant(x, byId('e-m-ceo'), employees, now, '  ')).toThrow('差し戻す理由を入れてください')
    x = returnToApplicant(x, byId('e-m-ceo'), employees, now, '領収書が読めません')
    expect(x.status).toBe('returned')
    expect(isEditable(x)).toBe(true)
    expect(x.history.at(-1)).toMatchObject({ action: 'return', stepKind: 'upperManager', comment: '領収書が読めません' })
    x = submit({ ...x, lines: [line(40_000)] }, byId('e-m-sales-1'), employees, settings, now)
    expect(x.currentStep).toBe(0)
    expect(x.route.map((s) => s.kind)).toEqual(['manager', 'accounting']) // 金額を直したので経路も変わる
  })

  it('取り下げは申請者本人が、承認待ちのときだけ。下書きに戻る', () => {
    const x = submit(draft('e-m-sales-1'), byId('e-m-sales-1'), employees, settings, now)
    expect(() => withdraw(x, byId('e-m-sales-mgr'), now)).toThrow(FlowError)
    const w = withdraw(x, byId('e-m-sales-1'), now)
    expect(w.status).toBe('draft')
    expect(() => withdraw(w, byId('e-m-sales-1'), now)).toThrow(FlowError)
  })

  it('申請は本人だけ。承認待ち・承認済みはもう一度申請できない', () => {
    expect(() => submit(draft('e-m-sales-1'), byId('e-m-sales-2'), employees, settings, now)).toThrow('申請できるのは申請者本人だけです')
    const x = submit(draft('e-m-sales-1'), byId('e-m-sales-1'), employees, settings, now)
    expect(() => submit(x, byId('e-m-sales-1'), employees, settings, now)).toThrow(FlowError)
  })

  it('入力に問題があれば申請できない(最初の問題の文)', () => {
    expect(() => submit(draft('e-m-sales-1', 0), byId('e-m-sales-1'), employees, settings, now)).toThrow('金額は 1 円以上の整数で入れてください')
  })
})

describe('明細', () => {
  it('承認経路は合計金額で決まる(1 件ずつは小さくても、合計が設定以上なら上長の上長が入る)', () => {
    const x = submit(draft('e-m-sales-1', 0, { lines: [line(30_000), line(20_000, { id: 'l-2' })] }), byId('e-m-sales-1'), employees, settings, now)
    expect(expenseTotal(x)).toBe(50_000)
    expect(x.route.map((s) => s.kind)).toEqual(['manager', 'upperManager', 'accounting'])
  })
  it('支払った日の範囲・領収書の ID をまとめる', () => {
    const x = draft('e-m-sales-1', 0, { lines: [line(1, { date: '2026-11-20', receiptIds: ['a'] }), line(2, { date: '2026-11-03', receiptIds: ['b', 'c'] })] })
    expect(expenseDateRange(x)).toEqual({ from: '2026-11-03', to: '2026-11-20' })
    expect(expenseReceiptIds(x)).toEqual(['a', 'b', 'c'])
    expect(expenseDateRange({ lines: [] })).toBeNull()
  })
  it('控除は明細ごとに出して足す(登録番号あり 100% + 無し 70%)。電車は種類で公共交通機関になる', () => {
    const d = expenseDeduction({ lines: [
      line(11_000, { invoiceNumber: 'T0000000000017' }),
      line(11_000, { id: 'l-2' }),
      line(1_100, { id: 'l-3', category: 'train' }),
    ] }, { ...settings, smallAmountSpecial: false })
    expect(d.lines.map((l) => l.basis)).toEqual(['qualified', 'transitional', 'publicTransport'])
    expect(d.tax).toBe(2_100)
    expect(d.deductible).toBe(1_000 + 700 + 100)
  })
})

describe('入力の確認', () => {
  const ok = draft('e-m-sales-1')
  it('問題が無ければ空', () => {
    expect(validateExpenseInput(ok, '2026-11-30')).toEqual([])
  })
  it('件名が空・明細が無い・明細が多すぎる・合計が大きすぎる', () => {
    const errs = (over: Partial<Expense>) => validateExpenseInput({ ...ok, ...over }, '2026-11-30').map((e) => [e.line, e.field])
    expect(errs({ title: ' ' })).toEqual([[null, 'title']])
    expect(errs({ lines: [] })).toEqual([[null, 'lines']])
    expect(errs({ lines: Array.from({ length: MAX_LINES + 1 }, (_, i) => line(1, { id: `l${i}` })) })).toEqual([[null, 'lines']])
    expect(errs({ lines: [line(6_000_000), line(5_000_000, { id: 'l-2' })] })).toEqual([[null, 'lines']])
  })
  it('明細ごと: 未来の日・空の支払先・小数や 0 円・大きすぎる金額・形の違う登録番号。何件目かと、文に明細の番号が付く', () => {
    const errs = (over: Partial<ExpenseLine>) => validateExpenseInput({ ...ok, lines: [line(100), line(100, { id: 'l-2', ...over })] }, '2026-11-30')
    const fields = (over: Partial<ExpenseLine>) => errs(over).map((e) => [e.line, e.field])
    expect(fields({ date: '2026-12-01' })).toEqual([[1, 'date']])
    expect(fields({ date: '' })).toEqual([[1, 'date']])
    expect(fields({ payee: ' ' })).toEqual([[1, 'payee']])
    expect(fields({ amount: 1.5 })).toEqual([[1, 'amount']])
    expect(fields({ amount: 0 })).toEqual([[1, 'amount']])
    expect(fields({ amount: 10_000_001 })).toEqual([[1, 'amount']])
    expect(fields({ invoiceNumber: 'T123' })).toEqual([[1, 'invoiceNumber']])
    expect(errs({ payee: '' })[0].message).toBe('明細 2: 支払先を入れてください')
  })
})
