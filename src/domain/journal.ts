// ============================================================
// 仕訳: 承認済みの立替経費から仕訳を作り、会計ソフトの取り込み用の CSV にする
//   ・申請の明細 1 件 = 仕訳 1 行(借方: 経費の種類の勘定科目 / 貸方: 未払金など)。計上日は明細の支払った日
//   ・貸方の補助科目: 立替は社員名、法人カードはカード名
//   ・インボイスの控除の割合(経過措置など)は、ソフトごとの書き方で出す(下の TAX_NOTATION)
//   ・各ソフトの取り込み形式は改定されることがあるので、取り込む前に各ソフトの最新のテンプレートで確かめる。書き方はこのファイルの表だけを直せばよい
// ============================================================
import { accountOf, type Account, type AccountSettings } from './accounts'
import { cardLabel, type CorporateCard } from './card'
import { expenseDeduction, type Expense } from './expense'
import type { Deduction, TaxCategory } from './invoice'
import type { CompanySettings, Employee } from './types'

export interface JournalEntry {
  expenseId: string
  lineId: string
  /** 計上日(明細の支払った日) */
  date: string
  debit: Account
  credit: Account
  /** 貸方の補助科目(社員名・カード名) */
  creditSub: string
  /** 税込金額 */
  amount: number
  /** 含まれる消費税額 */
  tax: number
  taxCategory: TaxCategory
  deduction: Deduction
  invoiceNumber: string | null
  /** 摘要 */
  description: string
}

/** 仕訳にする申請(承認済み・計上日がその期間の明細を持つ・書き出し済みは含めるかどうか) */
export interface JournalFilter {
  /** 期間(YYYY-MM-DD。両端を含む) */
  from: string
  to: string
  includeExported: boolean
}

/** 承認済みの申請から仕訳を作る(期間で明細を絞る)。勘定科目が見つからない明細は飛ばさず、errors に入れる */
export function buildJournal(
  expenses: readonly Expense[], filter: JournalFilter,
  ctx: { settings: CompanySettings; employees: readonly Employee[]; cards: readonly CorporateCard[] },
): { entries: JournalEntry[]; errors: string[] } {
  const acc: AccountSettings = ctx.settings.accounts
  const entries: JournalEntry[] = []
  const errors: string[] = []
  const targets = expenses
    .filter((x) => x.status === 'approved' && (filter.includeExported || !x.journalExportedAt))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  for (const x of targets) {
    const applicant = ctx.employees.find((e) => e.id === x.applicantId)
    const d = expenseDeduction(x, ctx.settings)
    x.lines.forEach((l, i) => {
      if (l.date < filter.from || l.date > filter.to) return
      const debit = accountOf(acc, acc.byCategory[l.category])
      const card = l.cardId ? ctx.cards.find((c) => c.id === l.cardId) : undefined
      const credit = accountOf(acc, l.cardId ? acc.cardCredit : acc.reimburseCredit)
      if (!debit || !credit) { errors.push(`「${x.title}」の明細 ${i + 1}: 勘定科目が見つかりません`); return }
      entries.push({
        expenseId: x.id, lineId: l.id, date: l.date, debit, credit,
        creditSub: l.cardId ? (card ? cardLabel(card) : '法人カード') : (applicant?.name ?? ''),
        amount: l.amount, tax: d.lines[i].tax, taxCategory: l.taxCategory, deduction: d.lines[i], invoiceNumber: l.invoiceNumber,
        description: [x.title, l.payee, l.memo].filter((s) => s.trim() !== '').join(' / '),
      })
    })
  }
  entries.sort((a, b) => a.date.localeCompare(b.date))
  return { entries, errors }
}

// ---- 会計ソフトごとの書き方 ----------------------------------------------------

export type JournalFormat = 'generic' | 'freee' | 'moneyforward' | 'yayoi'

export const JOURNAL_FORMATS: readonly { id: JournalFormat; label: string; encoding: 'utf-8' | 'shift_jis'; note: string }[] = [
  { id: 'generic', label: '汎用(このアプリの形)', encoding: 'utf-8', note: '見出しつき。控除の根拠と割合・登録番号の列があります' },
  { id: 'freee', label: 'freee 会計(取引のインポート)', encoding: 'utf-8', note: '支出の取引(未決済)として取り込む形。取引先は社員名・カード名' },
  { id: 'moneyforward', label: 'マネーフォワード クラウド会計(仕訳帳のインポート)', encoding: 'utf-8', note: '経過措置は「インボイス」の列(例: 70%控除)に出します' },
  { id: 'yayoi', label: '弥生会計(仕訳日記帳のインポート)', encoding: 'shift_jis', note: '見出しなし・Shift_JIS。経過措置は税区分の末尾(例: 区分70%)に出します' },
]

const RATE_LABEL: Record<TaxCategory, string> = { standard10: '10%', reduced8: '8%(軽減)', none: '対象外' }

/** 税区分の書き方(ソフトごと)。経過措置・控除できない場合の書き方もここで決める */
const TAX_NOTATION: Record<Exclude<JournalFormat, 'generic'>, (t: TaxCategory, d: Deduction) => { tax: string; invoice: string }> = {
  // freee: 経過措置は「課対仕入(控70)10%」のように税区分に入れる
  freee: (t, d) => {
    if (t === 'none' || d.basis === 'notTaxable') return { tax: '対象外', invoice: '' }
    const rate = t === 'reduced8' ? '8%（軽）' : '10%'
    if (d.basis === 'transitional') return { tax: `課対仕入(控${d.percent})${rate}`, invoice: '' }
    if (d.basis === 'none') return { tax: '対象外', invoice: '' } // 経過措置が終わったあと(控除なし)
    return { tax: `課対仕入${rate}`, invoice: '' }
  },
  // マネーフォワード: 税区分とは別の「インボイス」の列に、経過措置の割合を入れる(空 = 適格)
  moneyforward: (t, d) => {
    if (t === 'none' || d.basis === 'notTaxable') return { tax: '対象外', invoice: '' }
    const tax = t === 'reduced8' ? '課税仕入 (軽)8%' : '課税仕入 10%'
    if (d.basis === 'transitional') return { tax, invoice: `${d.percent}%控除` }
    if (d.basis === 'none') return { tax, invoice: '控除不可' }
    return { tax, invoice: '' }
  },
  // 弥生: 税区分の末尾に請求書区分と控除の割合を足す(例: 課対仕入内10%区分70%、控除できなければ 区分控不)
  yayoi: (t, d) => {
    if (t === 'none' || d.basis === 'notTaxable') return { tax: '対象外', invoice: '' }
    const base = t === 'reduced8' ? '課対仕入内軽減8%' : '課対仕入内10%'
    if (d.basis === 'transitional') return { tax: `${base}区分${d.percent}%`, invoice: '' }
    if (d.basis === 'none') return { tax: `${base}区分控不`, invoice: '' }
    return { tax: base, invoice: '' }
  },
}

/** 画面の確認用: その形での税区分の書き方 */
export function taxNotation(format: JournalFormat, e: JournalEntry): string {
  if (format === 'generic') return RATE_LABEL[e.taxCategory]
  const n = TAX_NOTATION[format](e.taxCategory, e.deduction)
  return n.invoice ? `${n.tax}(${n.invoice})` : n.tax
}

const slash = (ymd: string) => ymd.replaceAll('-', '/')

/** CSV の 1 マス(カンマ・ダブルクォート・改行を含むときは囲む) */
const cell = (v: string | number): string => {
  const s = String(v)
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}
const toCsv = (rows: (string | number)[][]) => rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'

/** 仕訳を CSV の文字列にする(文字コードの変換は encodeJournal で) */
export function journalCsv(format: JournalFormat, entries: readonly JournalEntry[]): string {
  switch (format) {
    case 'generic':
      return toCsv([
        ['計上日', '借方勘定科目', '借方科目コード', '貸方勘定科目', '貸方補助科目', '金額', '税率', '消費税額', '控除の根拠', '控除の割合(%)', '控除できる税額', '登録番号', '摘要'],
        ...entries.map((e) => [
          slash(e.date), e.debit.name, e.debit.code, e.credit.name, e.creditSub, e.amount, RATE_LABEL[e.taxCategory], e.tax,
          e.deduction.basis, e.deduction.percent, e.deduction.deductible, e.invoiceNumber ?? '', e.description,
        ]),
      ])
    case 'freee':
      return toCsv([
        ['収支区分', '管理番号', '発生日', '決済期日', '取引先', '勘定科目', '税区分', '金額', '税計算区分', '税額', '備考'],
        ...entries.map((e) => ['支出', '', slash(e.date), '', e.creditSub, e.debit.name, TAX_NOTATION.freee(e.taxCategory, e.deduction).tax, e.amount, '内税', e.tax, e.description]),
      ])
    case 'moneyforward':
      return toCsv([
        ['取引No', '取引日', '借方勘定科目', '借方補助科目', '借方部門', '借方取引先', '借方税区分', '借方インボイス', '借方金額(円)', '借方税額',
          '貸方勘定科目', '貸方補助科目', '貸方部門', '貸方取引先', '貸方税区分', '貸方インボイス', '貸方金額(円)', '貸方税額', '摘要'],
        ...entries.map((e, i) => {
          const n = TAX_NOTATION.moneyforward(e.taxCategory, e.deduction)
          return [i + 1, slash(e.date), e.debit.name, '', '', '', n.tax, n.invoice, e.amount, e.tax, e.credit.name, e.creditSub, '', '', '対象外', '', e.amount, 0, e.description]
        }),
      ])
    case 'yayoi':
      // 仕訳日記帳(25 項目・見出しなし)。識別フラグ 2000 = 1 行の仕訳
      return toCsv(entries.map((e) => [
        '2000', '', '', slash(e.date), e.debit.name, '', '', TAX_NOTATION.yayoi(e.taxCategory, e.deduction).tax, e.amount, e.tax,
        e.credit.name, e.creditSub, '', '対象外', e.amount, 0, e.description, '', '', '0', '', '', '0', '0', 'no',
      ]))
  }
}

// ---- 文字コード ----------------------------------------------------------------

let sjisTable: Map<string, number[]> | null = null

/** Shift_JIS の表を、ブラウザの TextDecoder から作る(1 回だけ) */
function buildSjisTable(): Map<string, number[]> {
  const table = new Map<string, number[]>()
  const dec = new TextDecoder('shift_jis')
  for (let b = 0xa1; b <= 0xdf; b++) table.set(dec.decode(new Uint8Array([b])), [b]) // 半角カナ
  const leads = [...Array.from({ length: 0x9f - 0x81 + 1 }, (_, i) => 0x81 + i), ...Array.from({ length: 0xfc - 0xe0 + 1 }, (_, i) => 0xe0 + i)]
  for (const hi of leads) {
    for (let lo = 0x40; lo <= 0xfc; lo++) {
      if (lo === 0x7f) continue
      const ch = dec.decode(new Uint8Array([hi, lo]))
      if (ch.length === 1 && ch !== '�' && !table.has(ch)) table.set(ch, [hi, lo])
    }
  }
  return table
}

/**
 * Windows の Shift_JIS(CP932)で、見た目が同じでも別の文字として扱われるもの → 表にある文字
 *   Mac の入力の「〜」(U+301C)は、Windows では「～」(U+FF5E)になる、など
 */
const SJIS_ALIASES: Record<string, string> = {
  '〜': '～', // 〜 → ～
  '−': '－', // − → －
  '‖': '∥', // ‖ → ∥
  '—': '―', // — → ―
  '¢': '￠', // ¢ → ￠
  '£': '￡', // £ → ￡
  '¬': '￢', // ¬ → ￢
}

/** 文字列を Shift_JIS にする。表に無い文字は「?」にし、その文字を返す */
export function encodeShiftJis(text: string): { bytes: Uint8Array; unmappable: string[] } {
  sjisTable ??= buildSjisTable()
  const out: number[] = []
  const unmappable = new Set<string>()
  for (const ch of text) {
    const code = ch.codePointAt(0)!
    if (code < 0x80) { out.push(code); continue }
    const bytes = sjisTable.get(ch) ?? sjisTable.get(SJIS_ALIASES[ch] ?? '')
    if (bytes) out.push(...bytes)
    else { out.push(0x3f); unmappable.add(ch) }
  }
  return { bytes: new Uint8Array(out), unmappable: [...unmappable] }
}

/** 書き出すバイト列(UTF-8 は BOM つき) */
export function encodeJournal(format: JournalFormat, csv: string): { bytes: Uint8Array; unmappable: string[] } {
  const enc = JOURNAL_FORMATS.find((f) => f.id === format)!.encoding
  if (enc === 'shift_jis') return encodeShiftJis(csv)
  const body = new TextEncoder().encode(csv)
  const bytes = new Uint8Array(body.length + 3)
  bytes.set([0xef, 0xbb, 0xbf])
  bytes.set(body, 3)
  return { bytes, unmappable: [] }
}
