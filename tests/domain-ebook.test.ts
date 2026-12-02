// ============================================================
// 電子帳簿保存法(src/domain/ebook.ts): 訂正の差分・検索・入力期間
// ============================================================
import { describe, expect, it } from 'vitest'
import {
  changeText, diffExpense, EMPTY_QUERY, inputDeadline, isLateInput, revisionFileIds, searchRecords, validateQuery, wasEverSubmitted,
} from '@/domain/ebook'
import type { Expense, ExpenseLine } from '@/domain/expense'

const line = (id: string, over: Partial<ExpenseLine> = {}): ExpenseLine => ({
  id, date: '2026-11-18', category: 'supplies', payee: 'ダミー文具店', memo: '', amount: 2_980, taxCategory: 'standard10', invoiceNumber: null, receiptIds: [], cardId: null, ...over,
})
const expense = (id: string, lines: ExpenseLine[], over: Partial<Expense> = {}): Expense => ({
  id, companyId: 'c', applicantId: 'e1', title: '展示会の準備', lines, tripId: null, journalExportedAt: null, revisions: [], status: 'pending',
  route: [], currentStep: 0, history: [{ action: 'submit', actorId: 'e1', at: '', comment: '', stepKind: null }], createdAt: '', updatedAt: '', ...over,
})

describe('訂正の差分', () => {
  it('同じなら空', () => {
    const x = expense('x1', [line('l1')])
    expect(diffExpense(x, { title: x.title, lines: [line('l1')] })).toEqual([])
  })
  it('件名・項目の変更・明細の追加と削除・領収書の付け外しを残す', () => {
    const before = expense('x1', [line('l1', { receiptIds: ['f1'] }), line('l2', { payee: '喫茶ダミー', amount: 864, receiptIds: ['f2'] })])
    const after = {
      title: '展示会の準備(直し)',
      lines: [
        line('l1', { amount: 2_890, invoiceNumber: 'T0000000000017', receiptIds: ['f1', 'f3'] }),
        line('l3', { payee: '架空鉄道', amount: 1_340, receiptIds: ['f4'] }),
      ],
    }
    expect(diffExpense(before, after)).toEqual([
      { kind: 'title', before: '展示会の準備', after: '展示会の準備(直し)' },
      { kind: 'lineChanged', lineId: 'l1', field: '金額', before: '2,980 円', after: '2,890 円' },
      { kind: 'lineChanged', lineId: 'l1', field: '登録番号', before: 'なし', after: 'T0000000000017' },
      { kind: 'receiptAdded', lineId: 'l1', fileId: 'f3' },
      { kind: 'lineRemoved', lineId: 'l2', summary: '2026-11-18 喫茶ダミー 864 円' },
      { kind: 'receiptRemoved', lineId: 'l2', fileId: 'f2' },
      { kind: 'lineAdded', lineId: 'l3', summary: '2026-11-18 架空鉄道 1,340 円' },
      { kind: 'receiptAdded', lineId: 'l3', fileId: 'f4' },
    ])
  })
  it('履歴の文・履歴に残るファイル・一度申請したか', () => {
    const name = (id: string) => `${id}.png`
    expect(changeText({ kind: 'lineChanged', lineId: 'l', field: '金額', before: '1 円', after: '2 円' }, name)).toBe('金額: 「1 円」→「2 円」')
    expect(changeText({ kind: 'receiptRemoved', lineId: 'l', fileId: 'f1' }, name)).toBe('領収書を外した: f1.png(画像は残しています)')
    const x = expense('x1', [], { revisions: [{ at: '', actorId: 'e1', changes: [{ kind: 'receiptRemoved', lineId: 'l', fileId: 'f1' }, { kind: 'title', before: 'a', after: 'b' }] }] })
    expect(revisionFileIds(x)).toEqual(['f1'])
    expect(wasEverSubmitted(x)).toBe(true)
    expect(wasEverSubmitted(expense('x2', [], { history: [] }))).toBe(false)
  })
})

describe('検索(取引年月日・取引金額・取引先)', () => {
  const xs = [
    expense('x1', [line('a', { date: '2026-11-05', payee: 'ﾀﾞﾐｰ文具店', amount: 1_000 }), line('b', { date: '2026-11-20', payee: '架空鉄道', amount: 5_000 })]),
    expense('x2', [line('c', { date: '2026-11-10', payee: 'レストラン見本亭', amount: 68_200 })], { status: 'approved' }),
    expense('x3', [line('d', { date: '2026-11-10', payee: 'ダミー文具店', amount: 9_999 })], { status: 'draft', history: [] }), // 申請していない下書き
    expense('x4', [line('e', { date: '2026-11-11', payee: 'ダミー文具店', amount: 700 })], { status: 'draft' }), // 取り下げた(一度申請した)
  ]
  const ids = (q: Partial<typeof EMPTY_QUERY>) => searchRecords(xs, { ...EMPTY_QUERY, ...q }).map((r) => r.line.id)
  it('条件なしなら、申請していない下書きを除いた全部(取引日の新しい順)', () => {
    expect(ids({})).toEqual(['b', 'e', 'c', 'a'])
  })
  it('日付の範囲・金額の範囲(両端を含む)', () => {
    expect(ids({ dateFrom: '2026-11-10', dateTo: '2026-11-11' })).toEqual(['e', 'c'])
    expect(ids({ amountMin: 1_000, amountMax: 5_000 })).toEqual(['b', 'a'])
  })
  it('取引先は部分一致で、半角カナ・全角・空白の違いをならす', () => {
    expect(ids({ payee: 'ダミー 文具' })).toEqual(['e', 'a'])
  })
  it('項目を組み合わせる', () => {
    expect(ids({ payee: '文具', amountMax: 800 })).toEqual(['e'])
    expect(ids({ payee: '文具', dateFrom: '2026-12-01' })).toEqual([])
  })
  it('範囲が逆なら理由を返す', () => {
    expect(validateQuery({ ...EMPTY_QUERY, dateFrom: '2026-12-01', dateTo: '2026-11-01', amountMin: 10, amountMax: 1 })).toEqual(['取引日の範囲が逆です', '金額の範囲が逆です'])
  })
})

describe('入力期間(2 か月と 7 営業日)', () => {
  it('2 か月後から、土日を除いて 7 日', () => {
    expect(inputDeadline('2026-11-12')).toBe('2027-01-21') // 2027-01-12(火)から 7 営業日
  })
  it('2 か月後に同じ日が無ければ月末から数える', () => {
    expect(inputDeadline('2026-12-31')).toBe('2027-03-09') // 2027-02-28(日)から 7 営業日
  })
  it('期限の日までは間に合う。次の日からは過ぎている', () => {
    expect(isLateInput('2026-11-12', '2027-01-21')).toBe(false)
    expect(isLateInput('2026-11-12', '2027-01-22')).toBe(true)
  })
})
