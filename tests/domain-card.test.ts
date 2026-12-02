// ============================================================
// 法人カード(src/domain/card.ts): CSV の読み取り・文字コード・重複の除外・自動の突合・内訳
// ============================================================
import { describe, expect, it } from 'vitest'
import {
  autoMatch, decodeCsv, foreignCardLines, newRowsOnly, normalizeAmount, normalizeDate, parseCardCsv, parseCsv, paymentBreakdown, reconciliation,
  type CardTransaction, type CorporateCard,
} from '@/domain/card'
import type { Expense, ExpenseLine } from '@/domain/expense'

const tx = (id: string, date: string, amount: number, over: Partial<CardTransaction> = {}): CardTransaction => ({
  id, companyId: 'c', cardId: 'card-a', date, merchant: 'ﾃｽﾄ', amount, importedAt: '2026-11-30T00:00:00.000Z', match: null, ...over,
})
const line = (id: string, date: string, amount: number, cardId: string | null = 'card-a'): ExpenseLine => ({
  id, date, category: 'meeting', payee: 'テスト', memo: '', amount, taxCategory: 'standard10', invoiceNumber: null, receiptIds: [], cardId,
})
const expense = (id: string, lines: ExpenseLine[], status: Expense['status'] = 'pending'): Expense => ({
  id, companyId: 'c', applicantId: 'e1', title: 't', lines, tripId: null, journalExportedAt: null, revisions: [], status, route: [], currentStep: 0, history: [], createdAt: '', updatedAt: '',
})

describe('CSV', () => {
  it('ダブルクォートの中のカンマ・改行・"" と、BOM・CRLF・空行を扱う', () => {
    expect(parseCsv('﻿a,"b,c","d""e"\r\n"f\ng",h\r\n\r\n')).toEqual([['a', 'b,c', 'd"e'], ['f\ng', 'h']])
  })
  it('日付と金額を整える', () => {
    expect(normalizeDate('2026/11/5')).toBe('2026-11-05')
    expect(normalizeDate('２０２６年１１月０５日')).toBe('2026-11-05')
    expect(normalizeDate('2026-02-30')).toBeNull()
    expect(normalizeDate('11/5')).toBeNull()
    expect(normalizeAmount('"¥1,234"'.replaceAll('"', ''))).toBe(1_234)
    expect(normalizeAmount('１，２００円')).toBe(1_200)
    expect(normalizeAmount('-500')).toBe(-500)
    expect(normalizeAmount('abc')).toBeNull()
  })
  it('見出しの名前で列を見つける(並び順・ほかの列は問わない)。読めない行は理由つきで飛ばす', () => {
    const csv = [
      'ご利用者,ご利用金額,ご利用店名,ご利用日,備考',
      '本人,"1,200",喫茶ダミー,2026/11/05,',
      '本人,-300,喫茶ダミー,2026/11/06,返品',
      '本人,abc,喫茶ダミー,2026/11/07,',
      '本人,500,,2026/11/08,',
      '本人,500,店,2026/13/01,',
    ].join('\n')
    expect(parseCardCsv(csv)).toEqual({
      rows: [{ date: '2026-11-05', merchant: '喫茶ダミー', amount: 1_200 }],
      errors: [
        { line: 3, message: '返金・0 円の行は取り込みません' },
        { line: 4, message: '利用金額が読めません' },
        { line: 5, message: '利用先が空です' },
        { line: 6, message: '利用日が読めません' },
      ],
    })
  })
  it('見出しが無い・空なら、理由を返す', () => {
    expect(parseCardCsv('a,b,c\n1,2,3').errors[0].message).toContain('見出しの行')
    expect(parseCardCsv('').errors[0].message).toBe('CSV が空です')
  })
  it('UTF-8 で読めなければ Shift_JIS で読む', () => {
    const sjis = new Uint8Array([0x97, 0x98, 0x97, 0x70, 0x93, 0xfa]) // 「利用日」
    expect(decodeCsv(sjis)).toBe('利用日')
    expect(decodeCsv(new TextEncoder().encode('利用日'))).toBe('利用日')
  })
})

describe('重複の除外', () => {
  it('利用先は半角カナと全角の違いをならして比べる', () => {
    expect(newRowsOnly('card-a', [{ date: '2026-11-05', merchant: 'カフェ', amount: 500 }], [tx('t1', '2026-11-05', 500, { merchant: 'ｶﾌｪ' })]).duplicates).toBe(1)
  })
  it('取り込み済みの行は除く。同じ行が複数あれば件数で数える。ほかのカードの明細とは比べない', () => {
    const existing = [tx('t1', '2026-11-05', 500, { merchant: 'A' }), tx('t2', '2026-11-05', 500, { merchant: 'B', cardId: 'card-b' })]
    const rows = [
      { date: '2026-11-05', merchant: 'A', amount: 500 },
      { date: '2026-11-05', merchant: 'A', amount: 500 },
      { date: '2026-11-05', merchant: 'B', amount: 500 },
    ]
    expect(newRowsOnly('card-a', rows, existing)).toEqual({ rows: [rows[1], rows[2]], duplicates: 1 })
  })
})

describe('自動の突合', () => {
  it('同じ金額で日付の差が 3 日以内なら結ぶ。4 日以上・金額違い・下書き・ほかのカード・立替は結ばない', () => {
    const expenses = [
      expense('x1', [line('l1', '2026-11-08', 1_000), line('l2', '2026-11-20', 2_000), line('l3', '2026-11-20', 3_000, null)]),
      expense('x2', [line('l4', '2026-11-10', 4_000)], 'draft'),
      expense('x3', [line('l5', '2026-11-10', 5_000, 'card-b')]),
    ]
    const txs = [
      tx('t1', '2026-11-05', 1_000), // 3 日差 → 結ぶ
      tx('t2', '2026-11-15', 2_000), // 5 日差 → 結ばない
      tx('t3', '2026-11-20', 3_000), // 立替の明細しかない
      tx('t4', '2026-11-10', 4_000), // 下書き
      tx('t5', '2026-11-10', 5_000), // ほかのカード
    ]
    expect(autoMatch('card-a', txs, expenses)).toEqual([{ transactionId: 't1', match: { expenseId: 'x1', lineId: 'l1' } }])
  })
  it('日付の差がいちばん小さいものを選ぶ。同じ差で 2 つあれば迷うので結ばない', () => {
    const expenses = [expense('x1', [line('l1', '2026-11-04', 1_000), line('l2', '2026-11-05', 1_000), line('l3', '2026-11-12', 2_000), line('l4', '2026-11-08', 2_000)])]
    const txs = [tx('t1', '2026-11-05', 1_000), tx('t2', '2026-11-10', 2_000)]
    expect(autoMatch('card-a', txs, expenses)).toEqual([{ transactionId: 't1', match: { expenseId: 'x1', lineId: 'l2' } }])
  })
  it('1 つの明細を 2 つのカード明細に結ばない。結び済みの明細・カード明細は使わない', () => {
    const expenses = [expense('x1', [line('l1', '2026-11-05', 1_000), line('l2', '2026-11-06', 700)])]
    const txs = [
      tx('t1', '2026-11-05', 1_000), tx('t2', '2026-11-05', 1_000),
      tx('t3', '2026-11-06', 700, { match: { expenseId: 'x9', lineId: 'other' } }),
      tx('t4', '2026-11-06', 700),
    ]
    const withTaken = [...txs, tx('t5', '2026-11-01', 1, { match: { expenseId: 'x1', lineId: 'l2' } })]
    expect(autoMatch('card-a', withTaken, expenses)).toEqual([{ transactionId: 't1', match: { expenseId: 'x1', lineId: 'l1' } }])
  })
  it('突合の状況: 結び済み・申請が無いカード明細・カード明細が無い申請の明細', () => {
    const expenses = [expense('x1', [line('l1', '2026-11-05', 1_000), line('l2', '2026-11-06', 700)])]
    const txs = [tx('t1', '2026-11-05', 1_000, { match: { expenseId: 'x1', lineId: 'l1' } }), tx('t2', '2026-11-07', 9_999)]
    const r = reconciliation('card-a', txs, expenses)
    expect(r.matched.map((t) => t.id)).toEqual(['t1'])
    expect(r.unmatchedTransactions.map((t) => t.id)).toEqual(['t2'])
    expect(r.unmatchedLines.map((c) => c.line.id)).toEqual(['l2'])
  })
})

describe('申請の金額の内訳とカードの確認', () => {
  it('立替(本人に払う)とカード払いに分ける', () => {
    expect(paymentBreakdown({ lines: [line('a', '2026-11-01', 1_000), line('b', '2026-11-01', 300, null)] })).toEqual({ reimburse: 300, card: 1_000 })
  })
  it('申請者が持っていないカードの明細を見つける', () => {
    const cards: CorporateCard[] = [{ id: 'card-a', companyId: 'c', name: 'A', last4: '0001', holderId: 'e1' }, { id: 'card-b', companyId: 'c', name: 'B', last4: '0002', holderId: 'e2' }]
    expect(foreignCardLines({ applicantId: 'e1', lines: [line('a', '2026-11-01', 1), line('b', '2026-11-01', 1, 'card-b'), line('c', '2026-11-01', 1, null), line('d', '2026-11-01', 1, 'nope')] }, cards)).toEqual([1, 3])
  })
})
