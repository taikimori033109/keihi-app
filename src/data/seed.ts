// ============================================================
// デモの初期データ(すべて架空)。「初期データに戻す」でもこれを入れ直す
//   2 社分を持ち、会社を切り替えて、データが混ざらないことを見せられるようにする
//   立替経費は、いろいろな状態(下書き・承認待ち・差し戻し・承認済み)を 1 件ずつ見せられるように置く。
//   状態は src/domain/approval.ts の関数でたどって作る(履歴と経路が実際の操作と同じになる)
//   出張は、承認済み(精算中)・承認待ち(日帰り)・下書きを置く
//   登録番号は 0 で始まるダミー(実在の番号は先頭が 1〜9 なので、実在の事業者と重ならない)
// ============================================================
import { approve, returnToApplicant, submit } from '@/domain/approval'
import type { Expense, ExpenseLine } from '@/domain/expense'
import { settlementAutoLines, submitTrip, type Trip, type TripInput } from '@/domain/travel'
import type { CardTransaction, CorporateCard } from '@/domain/card'
import { diffExpense } from '@/domain/ebook'
import { DEFAULT_COMPANY_SETTINGS, type Company, type Employee } from '@/domain/types'
import { DEFAULT_ACCOUNT_SETTINGS } from '@/domain/accounts'
import { DATA_VERSION, type AppData, type StoredFile } from './schema'

const emp = (companyId: string, id: string, name: string, title: string, travelGradeId: string, managerId: string | null, flags: Partial<Pick<Employee, 'isAccounting' | 'isAdmin'>> = {}): Employee => ({
  id, companyId, name, title, travelGradeId, managerId, isAccounting: flags.isAccounting ?? false, isAdmin: flags.isAdmin ?? false,
})

const COMPANIES: Company[] = [
  {
    id: 'c-mihon', name: '株式会社ミホン商事',
    // 勘定科目コードを持つ会社(コードは架空)
    settings: {
      ...structuredClone(DEFAULT_COMPANY_SETTINGS),
      accounts: {
        ...structuredClone(DEFAULT_ACCOUNT_SETTINGS),
        accounts: DEFAULT_ACCOUNT_SETTINGS.accounts.map((a, i) => ({ ...a, code: String(7100 + i * 10) })),
      },
    },
  },
  {
    id: 'c-sample', name: '合同会社サンプル工房',
    settings: {
      upperApprovalThreshold: 30_000, smallAmountSpecial: true, accounts: structuredClone(DEFAULT_ACCOUNT_SETTINGS),
      // 小さな会社の規程: 区分は 2 つ。日帰りは日当なし
      travel: {
        grades: [
          { id: 'executive', label: '代表', dailyAllowance: 3_000, lodging: 12_000 },
          { id: 'general', label: '社員', dailyAllowance: 2_000, lodging: 9_000 },
        ],
        dayTripPercent: 0,
      },
    },
  },
]

const EMPLOYEES: Employee[] = [
  // 株式会社ミホン商事: 社長 → 営業部長 → 営業部員 2 人。経理担当は社長の直下
  emp('c-mihon', 'e-m-ceo', '見本 一郎', '代表取締役', 'executive', null, { isAdmin: true }),
  emp('c-mihon', 'e-m-sales-mgr', '架空 花子', '営業部長', 'manager', 'e-m-ceo'),
  emp('c-mihon', 'e-m-sales-1', '試験 太郎', '営業部員', 'general', 'e-m-sales-mgr'),
  emp('c-mihon', 'e-m-sales-2', '仮名 次郎', '営業部員', 'general', 'e-m-sales-mgr'),
  emp('c-mihon', 'e-m-acc', '例示 三郎', '経理担当', 'general', 'e-m-ceo', { isAccounting: true }),
  // 合同会社サンプル工房: 代表 → 社員。代表が経理も兼ねる小さな会社
  emp('c-sample', 'e-s-rep', '模擬 四郎', '代表社員', 'executive', null, { isAccounting: true, isAdmin: true }),
  emp('c-sample', 'e-s-staff', '仮置 五月', '社員', 'general', 'e-s-rep'),
]

/** デモの領収書の画像(SVG を data: URL にしたもの) */
function receiptSvg(payee: string, amount: number, date: string, invoiceNumber: string | null): string {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
  const lines = [
    `<text x="160" y="50" font-size="22" text-anchor="middle" font-weight="bold">領 収 書</text>`,
    `<text x="24" y="100" font-size="14">${esc(date.replaceAll('-', '/'))}</text>`,
    `<text x="160" y="150" font-size="26" text-anchor="middle">¥${amount.toLocaleString('ja-JP')}-</text>`,
    `<line x1="40" y1="160" x2="280" y2="160" stroke="#333"/>`,
    `<text x="24" y="200" font-size="13">但し お品代として</text>`,
    `<text x="296" y="250" font-size="14" text-anchor="end">${esc(payee)}</text>`,
    invoiceNumber ? `<text x="296" y="272" font-size="11" text-anchor="end">登録番号 ${esc(invoiceNumber)}</text>` : '',
    `<text x="160" y="300" font-size="10" text-anchor="middle" fill="#999">(デモ用の架空の領収書)</text>`,
  ].join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><rect width="320" height="320" fill="#fffef8" stroke="#ccc"/><g font-family="sans-serif" fill="#222">${lines}</g></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

type SeedLine = Omit<ExpenseLine, 'id' | 'receiptIds' | 'memo' | 'cardId'> & { memo?: string; withReceipt: boolean; cardId?: string }

interface SeedExpense {
  id: string
  applicantId: string
  title: string
  lines: SeedLine[]
  /** 出張の精算なら、その出張申請の ID(日当・宿泊費の明細が自動で足される) */
  tripId?: string
  /** 申請のあとの操作(承認する人・差し戻す人と理由)。undefined なら下書きのまま */
  steps?: SeedExpenseStep[]
}

/** 申請のあとの操作。fix は差し戻しのあとに申請者が直して申請し直す(訂正の履歴が残る) */
type SeedExpenseStep =
  | { approve: string; comment?: string }
  | { return: string; comment: string }
  | { fix: (x: Expense, addReceipt: (lineIndex: number) => string) => Pick<Expense, 'title' | 'lines'> }

const SEED_EXPENSES: SeedExpense[] = [
  {
    id: 'x-m-007', applicantId: 'e-m-sales-1', title: '出張精算: 大阪', tripId: 't-m-001', steps: [],
    lines: [
      { date: '2026-11-10', category: 'train', payee: '架空新幹線', memo: '東京〜新大阪 往復', amount: 28_340, taxCategory: 'standard10', invoiceNumber: null, withReceipt: true },
    ],
  },
  {
    id: 'x-m-001', applicantId: 'e-m-sales-1', title: '取引先訪問(横浜)', steps: [],
    lines: [
      { date: '2026-11-25', category: 'train', payee: '架空鉄道', memo: '東京〜横浜 往復', amount: 1_340, taxCategory: 'standard10', invoiceNumber: null, withReceipt: false },
      { date: '2026-11-25', category: 'taxi', payee: 'サンプル交通', memo: '横浜駅〜取引先', amount: 1_800, taxCategory: 'standard10', invoiceNumber: 'T0000000000041', withReceipt: true, cardId: 'card-m-sales' },
    ],
  },
  {
    id: 'x-m-002', applicantId: 'e-m-sales-1', title: '取引先との会食(4 名)', steps: [{ approve: 'e-m-sales-mgr', comment: '大口の取引先なので了承します' }],
    lines: [
      { date: '2026-11-20', category: 'entertainment', payee: 'レストラン見本亭', amount: 68_200, taxCategory: 'standard10', invoiceNumber: 'T0000000000017', withReceipt: true, cardId: 'card-m-sales' },
    ],
  },
  {
    // 差し戻し → 金額を直し・領収書を付けて申請し直し → 上長が承認(訂正の履歴が残る見本)
    id: 'x-m-003', applicantId: 'e-m-sales-2', title: '展示会の準備',
    steps: [
      { return: 'e-m-sales-mgr', comment: '名札ケースの金額が領収書と違います。喫茶の領収書も付けてください' },
      {
        fix: (x, addReceipt) => ({
          title: x.title,
          lines: x.lines.map((l, i) => (i === 0 ? { ...l, amount: 2_890 } : { ...l, receiptIds: [...l.receiptIds, addReceipt(i)] })),
        }),
      },
      { approve: 'e-m-sales-mgr' },
    ],
    lines: [
      { date: '2026-11-18', category: 'supplies', payee: 'ダミー文具店', memo: '名札ケース 20 個', amount: 2_980, taxCategory: 'standard10', invoiceNumber: null, withReceipt: true }, // 最初は打ち間違い(正しくは 2,890)
      { date: '2026-11-18', category: 'meeting', payee: '喫茶ダミー', memo: '準備の打ち合わせ(飲み物)', amount: 864, taxCategory: 'reduced8', invoiceNumber: null, withReceipt: false },
    ],
  },
  {
    id: 'x-m-004', applicantId: 'e-m-sales-2', title: '終電後の帰宅', steps: [{ return: 'e-m-sales-mgr', comment: '領収書の画像を付けてください' }],
    lines: [
      { date: '2026-11-15', category: 'taxi', payee: 'サンプル交通', amount: 4_620, taxCategory: 'standard10', invoiceNumber: null, withReceipt: false },
    ],
  },
  {
    id: 'x-m-005', applicantId: 'e-m-sales-1', title: '業界の資料', steps: [{ approve: 'e-m-sales-mgr' }, { approve: 'e-m-acc' }],
    lines: [
      { date: '2026-11-05', category: 'books', payee: '書店ミホン', memo: '業界の年鑑', amount: 5_500, taxCategory: 'standard10', invoiceNumber: 'T0000000000025', withReceipt: true },
    ],
  },
  {
    id: 'x-m-006', applicantId: 'e-m-sales-1', title: '打ち合わせ',
    lines: [
      { date: '2026-11-28', category: 'meeting', payee: '喫茶ダミー', memo: 'コーヒー 2 杯', amount: 1_200, taxCategory: 'reduced8', invoiceNumber: null, withReceipt: false },
    ],
  },
  {
    // 承認済み(仕訳の書き出しの見本): 電車は公共交通機関、会食は登録番号なし・1 万円以上なので経過措置(70%)
    id: 'x-m-008', applicantId: 'e-m-sales-2', title: '客先訪問の交通費と会食', steps: [{ approve: 'e-m-sales-mgr' }, { approve: 'e-m-acc' }],
    lines: [
      { date: '2026-11-12', category: 'train', payee: '架空鉄道', memo: '本社〜客先 往復', amount: 2_340, taxCategory: 'standard10', invoiceNumber: null, withReceipt: false },
      { date: '2026-11-12', category: 'entertainment', payee: '居酒屋サンプル', memo: '客先との会食(3 名)', amount: 12_100, taxCategory: 'standard10', invoiceNumber: null, withReceipt: true },
    ],
  },
  {
    id: 'x-s-001', applicantId: 'e-s-staff', title: '出張中の通信', steps: [],
    lines: [
      { date: '2026-11-22', category: 'communication', payee: 'モバイル見本', memo: 'モバイル回線 1 週間', amount: 3_300, taxCategory: 'standard10', invoiceNumber: 'T0000000000033', withReceipt: true },
    ],
  },
  {
    id: 'x-s-002', applicantId: 'e-s-rep', title: '作業用品', steps: [],
    lines: [
      { date: '2026-11-21', category: 'supplies', payee: 'ダミー工具店', memo: '作業用の手袋', amount: 1_650, taxCategory: 'standard10', invoiceNumber: null, withReceipt: true },
    ],
  },
]

interface SeedTrip {
  id: string
  applicantId: string
  input: TripInput
  steps?: ({ approve: string; comment?: string } | { return: string; comment: string })[]
}

const SEED_TRIPS: SeedTrip[] = [
  {
    // 承認済み → 精算中(x-m-007)。概算が 5 万円以上なので社長の承認も入る
    id: 't-m-001', applicantId: 'e-m-sales-1', steps: [{ approve: 'e-m-sales-mgr' }, { approve: 'e-m-ceo' }, { approve: 'e-m-acc' }],
    input: { destination: '大阪', purpose: '取引先との商談・展示会の視察', startDate: '2026-11-10', endDate: '2026-11-12', transportEstimate: 29_000 },
  },
  {
    // 日帰り(日当は半額)。上長の承認待ち
    id: 't-m-002', applicantId: 'e-m-sales-2', steps: [],
    input: { destination: '名古屋', purpose: '新規の取引先への訪問', startDate: '2026-12-08', endDate: '2026-12-08', transportEstimate: 22_000 },
  },
  {
    id: 't-s-001', applicantId: 'e-s-staff',
    input: { destination: '仙台', purpose: '工具の展示会', startDate: '2026-12-15', endDate: '2026-12-16', transportEstimate: 24_000 },
  },
]

/** 初期データの操作をした時刻(申請・承認の履歴に入る)。1 件ごと・1 操作ごとに 1 時間ずつずらす */
const SEED_BASE = Date.parse('2026-11-29T09:00:00+09:00')

const who = (id: string) => EMPLOYEES.find((e) => e.id === id)!
const companyOf = (e: Employee) => COMPANIES.find((c) => c.id === e.companyId)!

function buildTrips(): Trip[] {
  return SEED_TRIPS.map((s, i) => {
    const applicant = who(s.applicantId)
    const company = companyOf(applicant)
    // 立替経費より前に操作したことにする
    let t = SEED_BASE - (i + 1) * 4 * 3_600_000 - 7 * 86_400_000
    const at = () => new Date((t += 3_600_000))
    const created = new Date(t).toISOString()
    let trip: Trip = {
      id: s.id, companyId: company.id, applicantId: applicant.id, ...s.input,
      status: 'draft', route: [], currentStep: 0, history: [], createdAt: created, updatedAt: created,
    }
    if (s.steps) {
      trip = submitTrip(trip, applicant, EMPLOYEES, company.settings, at())
      for (const step of s.steps) {
        trip = 'approve' in step
          ? approve(trip, who(step.approve), EMPLOYEES, at(), step.comment)
          : returnToApplicant(trip, who(step.return), EMPLOYEES, at(), step.comment)
      }
    }
    return trip
  })
}

function buildExpenses(): { expenses: Expense[]; files: StoredFile[] } {
  const trips = buildTrips()
  const expenses: Expense[] = []
  const files: StoredFile[] = []
  SEED_EXPENSES.forEach((s, i) => {
    const applicant = who(s.applicantId)
    const company = companyOf(applicant)
    let t = SEED_BASE + i * 4 * 3_600_000
    const at = () => new Date((t += 3_600_000))
    const lines: ExpenseLine[] = s.lines.map(({ withReceipt, ...l }, n) => {
      const id = `${s.id}-${n + 1}`
      const receiptIds: string[] = []
      if (withReceipt) {
        const fileId = `f-${id}`
        files.push({ id: fileId, companyId: company.id, name: `領収書_${l.payee}.svg`, type: 'image/svg+xml', dataUrl: receiptSvg(l.payee, l.amount, l.date, l.invoiceNumber), addedAt: new Date(t).toISOString() })
        receiptIds.push(fileId)
      }
      return { id, memo: '', cardId: null, ...l, receiptIds }
    })
    const trip = s.tripId ? trips.find((x) => x.id === s.tripId)! : null
    if (trip) {
      let n = lines.length
      lines.unshift(...settlementAutoLines(trip, company.settings.travel, applicant.travelGradeId, () => `${s.id}-${++n}`))
    }
    const created = new Date(t).toISOString()
    let x: Expense = {
      id: s.id, companyId: company.id, applicantId: applicant.id, title: s.title, lines, tripId: trip?.id ?? null, journalExportedAt: null, revisions: [],
      status: 'draft', route: [], currentStep: 0, history: [], createdAt: created, updatedAt: created,
    }
    if (s.steps) {
      x = submit(x, applicant, EMPLOYEES, company.settings, at())
      for (const step of s.steps) {
        if ('fix' in step) {
          const when = at()
          const before = x
          const after = step.fix(x, (lineIndex) => {
            const l = x.lines[lineIndex]
            const fileId = `f-${l.id}-fix`
            files.push({ id: fileId, companyId: company.id, name: `領収書_${l.payee}.svg`, type: 'image/svg+xml', dataUrl: receiptSvg(l.payee, l.amount, l.date, l.invoiceNumber), addedAt: when.toISOString() })
            return fileId
          })
          x = { ...x, ...after, revisions: [...x.revisions, { at: when.toISOString(), actorId: applicant.id, changes: diffExpense(before, after) }], updatedAt: when.toISOString() }
          x = submit(x, applicant, EMPLOYEES, company.settings, at())
        } else {
          x = 'approve' in step
            ? approve(x, who(step.approve), EMPLOYEES, at(), step.comment)
            : returnToApplicant(x, who(step.return), EMPLOYEES, at(), step.comment)
        }
      }
    }
    expenses.push(x)
  })
  return { expenses, files }
}

// ---- 法人カード ----
//   ミホン商事: 営業(試験 太郎)と社長のカード。明細は取り込み済みで、突合はまだ(経理が「自動で突合」すると 2 件が結ばれる)
//   未申請の明細(レンタカー・会議室)は、カードを持つ人が明細から申請を作れる
const CARDS: CorporateCard[] = [
  { id: 'card-m-sales', companyId: 'c-mihon', name: '法人カード(営業)', last4: '0001', holderId: 'e-m-sales-1' },
  { id: 'card-m-ceo', companyId: 'c-mihon', name: '法人カード(役員)', last4: '0002', holderId: 'e-m-ceo' },
  { id: 'card-s-rep', companyId: 'c-sample', name: '法人カード', last4: '0003', holderId: 'e-s-rep' },
]

const CARD_IMPORTED_AT = '2026-11-30T09:00:00+09:00'
const tx = (id: string, cardId: string, date: string, merchant: string, amount: number): CardTransaction => ({
  // 取り込みで整えた形(半角カナは全角に)にそろえる
  id, companyId: CARDS.find((c) => c.id === cardId)!.companyId, cardId, date, merchant: merchant.normalize('NFKC'), amount, importedAt: new Date(CARD_IMPORTED_AT).toISOString(), match: null,
})
const CARD_TRANSACTIONS: CardTransaction[] = [
  tx('ct-m-001', 'card-m-sales', '2026-11-20', 'ﾚｽﾄﾗﾝﾐﾎﾝﾃｲ', 68_200),
  tx('ct-m-002', 'card-m-sales', '2026-11-25', 'ｻﾝﾌﾟﾙｺｳﾂｳ', 1_800),
  tx('ct-m-003', 'card-m-sales', '2026-11-26', 'ｶｸｳﾚﾝﾀｶｰ', 7_700),
  tx('ct-m-004', 'card-m-ceo', '2026-11-15', 'ﾀﾞﾐｰｶｲｷﾞｼﾂ', 16_500),
  tx('ct-s-001', 'card-s-rep', '2026-11-18', 'ﾓｷﾞﾎｰﾑｾﾝﾀｰ', 4_400),
]

export function seedData(): AppData {
  return {
    version: DATA_VERSION,
    companies: structuredClone(COMPANIES),
    employees: structuredClone(EMPLOYEES),
    expenses: buildExpenses().expenses,
    trips: buildTrips(),
    cards: structuredClone(CARDS),
    cardTransactions: structuredClone(CARD_TRANSACTIONS),
  }
}

export function seedFiles(): StoredFile[] {
  return buildExpenses().files
}
