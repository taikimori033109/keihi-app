// ============================================================
// 仕訳(src/domain/journal.ts・accounts.ts): 対象の申請・期間・勘定科目と補助科目・ソフトごとの書き方・文字コード・設定の確認
// ============================================================
import { describe, expect, it } from 'vitest'
import { DEFAULT_ACCOUNT_SETTINGS, validateAccountSettings } from '@/domain/accounts'
import { buildJournal, encodeJournal, encodeShiftJis, journalCsv, taxNotation, type JournalEntry } from '@/domain/journal'
import type { CorporateCard } from '@/domain/card'
import type { Expense, ExpenseLine } from '@/domain/expense'
import { DEFAULT_TRAVEL_POLICY } from '@/domain/travel'
import type { CompanySettings, Employee } from '@/domain/types'
import { parseCsv } from '@/domain/card'

const settings: CompanySettings = { upperApprovalThreshold: 50_000, smallAmountSpecial: false, travel: DEFAULT_TRAVEL_POLICY, accounts: DEFAULT_ACCOUNT_SETTINGS }
const employees = [{ id: 'e1', companyId: 'c', name: '試験 太郎' }] as Employee[]
const cards: CorporateCard[] = [{ id: 'card-a', companyId: 'c', name: '法人カード(営業)', last4: '0001', holderId: 'e1' }]

const line = (id: string, over: Partial<ExpenseLine> = {}): ExpenseLine => ({
  id, date: '2026-11-12', category: 'meeting', payee: '喫茶ダミー', memo: '', amount: 3_300, taxCategory: 'standard10', invoiceNumber: null, receiptIds: [], cardId: null, ...over,
})
const expense = (id: string, lines: ExpenseLine[], over: Partial<Expense> = {}): Expense => ({
  id, companyId: 'c', applicantId: 'e1', title: '打ち合わせ', lines, tripId: null, journalExportedAt: null, revisions: [], status: 'approved',
  route: [], currentStep: 0, history: [], createdAt: '2026-11-13T00:00:00.000Z', updatedAt: '', ...over,
})
const nov = { from: '2026-11-01', to: '2026-11-30', includeExported: false }
const build = (xs: Expense[], f = nov) => buildJournal(xs, f, { settings, employees, cards })

describe('仕訳を作る', () => {
  it('承認済みの申請の明細 1 件ごとに 1 行。借方は種類の勘定科目、貸方は未払金で補助は社員名(立替)・カード名(カード払い)', () => {
    const { entries, errors } = build([expense('x1', [
      line('l1'),
      line('l2', { category: 'train', payee: '架空鉄道', memo: '往復', amount: 1_340, cardId: 'card-a', date: '2026-11-10' }),
    ])])
    expect(errors).toEqual([])
    expect(entries.map((e) => [e.date, e.debit.name, e.credit.name, e.creditSub, e.amount, e.tax, e.description])).toEqual([
      ['2026-11-10', '旅費交通費', '未払金', '法人カード(営業)(…0001)', 1_340, 121, '打ち合わせ / 架空鉄道 / 往復'],
      ['2026-11-12', '会議費', '未払金', '試験 太郎', 3_300, 300, '打ち合わせ / 喫茶ダミー'],
    ])
  })
  it('承認済みでない申請・期間の外の明細・書き出し済みの申請は除く(書き出し済みは含めることもできる)', () => {
    const xs = [
      expense('x1', [line('l1'), line('l2', { date: '2026-12-01' })]),
      expense('x2', [line('l3')], { status: 'pending' }),
      expense('x3', [line('l4')], { journalExportedAt: '2026-11-30T00:00:00.000Z' }),
    ]
    expect(build(xs).entries.map((e) => e.lineId)).toEqual(['l1'])
    expect(build(xs, { ...nov, includeExported: true }).entries.map((e) => e.lineId)).toEqual(['l1', 'l4'])
  })
  it('勘定科目が見つからなければ、理由を返す', () => {
    const broken = { ...settings, accounts: { ...DEFAULT_ACCOUNT_SETTINGS, accounts: DEFAULT_ACCOUNT_SETTINGS.accounts.filter((a) => a.id !== 'meeting') } }
    const r = buildJournal([expense('x1', [line('l1')])], nov, { settings: broken, employees, cards })
    expect(r.entries).toEqual([])
    expect(r.errors).toEqual(['「打ち合わせ」の明細 1: 勘定科目が見つかりません'])
  })
})

describe('ソフトごとの税区分の書き方', () => {
  const entries = build([expense('x1', [
    line('q', { invoiceNumber: 'T0000000000017' }), // 適格
    line('t'), // 経過措置 70%(2026-11)
    line('r', { taxCategory: 'reduced8', amount: 1_080 }), // 軽減・経過措置
    line('n', { taxCategory: 'none', amount: 500 }), // 対象外
    line('p', { category: 'train', amount: 1_340 }), // 公共交通機関(帳簿のみ)
    line('a', { category: 'dailyAllowance', amount: 2_000 }), // 出張旅費等の特例
  ])]).entries
  const by = (id: string) => entries.find((e) => e.lineId === id)!
  it('freee: 経過措置は「課対仕入(控70)10%」', () => {
    expect(['q', 't', 'r', 'n', 'p', 'a'].map((id) => taxNotation('freee', by(id)))).toEqual([
      '課対仕入10%', '課対仕入(控70)10%', '課対仕入(控70)8%（軽）', '対象外', '課対仕入10%', '課対仕入10%',
    ])
  })
  it('マネーフォワード: 税区分とは別に、インボイスの列に「70%控除」', () => {
    expect(['q', 't', 'r', 'n'].map((id) => taxNotation('moneyforward', by(id)))).toEqual([
      '課税仕入 10%', '課税仕入 10%(70%控除)', '課税仕入 (軽)8%(70%控除)', '対象外',
    ])
  })
  it('弥生: 税区分の末尾に「区分70%」', () => {
    expect(['q', 't', 'r', 'n'].map((id) => taxNotation('yayoi', by(id)))).toEqual(['課対仕入内10%', '課対仕入内10%区分70%', '課対仕入内軽減8%区分70%', '対象外'])
  })
  it('経過措置が終わったあと(控除なし)は、弥生は「区分控不」、マネーフォワードは「控除不可」', () => {
    const late = build([expense('x1', [line('z', { date: '2031-10-01' })])], { from: '2031-10-01', to: '2031-10-31', includeExported: false }).entries[0]
    expect(taxNotation('yayoi', late)).toBe('課対仕入内10%区分控不')
    expect(taxNotation('moneyforward', late)).toBe('課税仕入 10%(控除不可)')
  })
})

describe('CSV', () => {
  const entries: JournalEntry[] = build([expense('x1', [line('l1', { memo: 'A社, B社と' })])]).entries
  it('汎用: 見出しつき。カンマを含む摘要は囲む', () => {
    const rows = parseCsv(journalCsv('generic', entries))
    expect(rows[0][0]).toBe('計上日')
    expect(rows[1]).toEqual(['2026/11/12', '会議費', '', '未払金', '試験 太郎', '3300', '10%', '300', 'transitional', '70', '210', '', '打ち合わせ / 喫茶ダミー / A社, B社と'])
  })
  it('freee: 支出・発生日・取引先・勘定科目・税区分・金額・内税', () => {
    expect(parseCsv(journalCsv('freee', entries))[1].slice(0, 10)).toEqual(['支出', '', '2026/11/12', '', '試験 太郎', '会議費', '課対仕入(控70)10%', '3300', '内税', '300'])
  })
  it('マネーフォワード: 借方の税区分とインボイスの列、貸方は対象外', () => {
    const r = parseCsv(journalCsv('moneyforward', entries))[1]
    expect(r.slice(0, 12)).toEqual(['1', '2026/11/12', '会議費', '', '', '', '課税仕入 10%', '70%控除', '3300', '300', '未払金', '試験 太郎'])
  })
  it('弥生: 見出しなしの 25 項目、識別フラグ 2000', () => {
    const r = parseCsv(journalCsv('yayoi', entries))
    expect(r).toHaveLength(1)
    expect(r[0]).toHaveLength(25)
    expect(r[0].slice(0, 12)).toEqual(['2000', '', '', '2026/11/12', '会議費', '', '', '課対仕入内10%区分70%', '3300', '300', '未払金', '試験 太郎'])
  })
})

describe('文字コード', () => {
  it('Shift_JIS にして読み戻すと同じ文字(半角カナ・全角記号を含む)', () => {
    const text = '会議費,ｶﾌｪ,課対仕入内10%区分70%,（軽）～\r\n'
    const { bytes, unmappable } = encodeShiftJis(text)
    expect(unmappable).toEqual([])
    expect(new TextDecoder('shift_jis').decode(bytes)).toBe(text)
  })
  it('Mac の「〜」(U+301C)などは、Windows の Shift_JIS で同じに見える文字にする', () => {
    const { bytes, unmappable } = encodeShiftJis('東京〜大阪−')
    expect(unmappable).toEqual([])
    expect(new TextDecoder('shift_jis').decode(bytes)).toBe('東京～大阪－')
  })
  it('Shift_JIS に無い文字は「?」にして知らせる', () => {
    const { bytes, unmappable } = encodeShiftJis('喫茶😀')
    expect(new TextDecoder('shift_jis').decode(bytes)).toBe('喫茶?')
    expect(unmappable).toEqual(['😀'])
  })
  it('弥生は Shift_JIS、ほかは BOM つきの UTF-8', () => {
    expect([...encodeJournal('generic', 'a').bytes]).toEqual([0xef, 0xbb, 0xbf, 0x61])
    expect([...encodeJournal('yayoi', '会').bytes]).toEqual([0x89, 0xef])
  })
})

describe('勘定科目の設定の確認', () => {
  it('既定は正しい', () => {
    expect(validateAccountSettings(DEFAULT_ACCOUNT_SETTINGS)).toEqual([])
  })
  it('名前が空・重複・コードが長い・対応先が無い', () => {
    const s = structuredClone(DEFAULT_ACCOUNT_SETTINGS)
    s.accounts[0].name = ''
    s.accounts[1].name = '雑費'
    s.accounts[2].code = '12345678901'
    s.cardCredit = 'nope'
    expect(validateAccountSettings(s).map((e) => e.message)).toEqual([
      '勘定科目の名前を入れてください',
      '勘定科目「接待交際費」のコードは英数字 10 文字までです',
      '勘定科目「雑費」が重複しています', // 2 つ目の「雑費」(一覧の後ろ)で見つかる
      '法人カードの貸方の勘定科目がありません',
    ])
  })
})
