// ============================================================
// デモの初期データ(すべて架空)。「初期データに戻す」でもこれを入れ直す
//   2 社分を持ち、会社を切り替えて、データが混ざらないことを見せられるようにする
//   立替経費は、いろいろな状態(下書き・承認待ち・差し戻し・承認済み)を 1 件ずつ見せられるように置く。
//   状態は src/domain/approval.ts の関数でたどって作る(履歴と経路が実際の操作と同じになる)
//   登録番号は 0 で始まるダミー(実在の番号は先頭が 1〜9 なので、実在の事業者と重ならない)
// ============================================================
import { approve, returnToApplicant, submit } from '@/domain/approval'
import type { Expense, ExpenseInput } from '@/domain/expense'
import { DEFAULT_COMPANY_SETTINGS, type Company, type Employee } from '@/domain/types'
import { DATA_VERSION, type AppData, type StoredFile } from './schema'

const emp = (companyId: string, id: string, name: string, title: string, managerId: string | null, flags: Partial<Pick<Employee, 'isAccounting' | 'isAdmin'>> = {}): Employee => ({
  id, companyId, name, title, managerId, isAccounting: flags.isAccounting ?? false, isAdmin: flags.isAdmin ?? false,
})

const COMPANIES: Company[] = [
  { id: 'c-mihon', name: '株式会社ミホン商事', settings: { ...DEFAULT_COMPANY_SETTINGS } },
  { id: 'c-sample', name: '合同会社サンプル工房', settings: { upperApprovalThreshold: 30_000, smallAmountSpecial: true } },
]

const EMPLOYEES: Employee[] = [
  // 株式会社ミホン商事: 社長 → 営業部長 → 営業部員 2 人。経理担当は社長の直下
  emp('c-mihon', 'e-m-ceo', '見本 一郎', '代表取締役', null, { isAdmin: true }),
  emp('c-mihon', 'e-m-sales-mgr', '架空 花子', '営業部長', 'e-m-ceo'),
  emp('c-mihon', 'e-m-sales-1', '試験 太郎', '営業部員', 'e-m-sales-mgr'),
  emp('c-mihon', 'e-m-sales-2', '仮名 次郎', '営業部員', 'e-m-sales-mgr'),
  emp('c-mihon', 'e-m-acc', '例示 三郎', '経理担当', 'e-m-ceo', { isAccounting: true }),
  // 合同会社サンプル工房: 代表 → 社員。代表が経理も兼ねる小さな会社
  emp('c-sample', 'e-s-rep', '模擬 四郎', '代表社員', null, { isAccounting: true, isAdmin: true }),
  emp('c-sample', 'e-s-staff', '仮置 五月', '社員', 'e-s-rep'),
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

interface SeedExpense {
  id: string
  applicantId: string
  input: Omit<ExpenseInput, 'receiptIds'>
  withReceipt: boolean
  /** 申請のあとの操作(承認する人・差し戻す人と理由)。undefined なら下書きのまま */
  steps?: ({ approve: string; comment?: string } | { return: string; comment: string })[]
}

const SEED_EXPENSES: SeedExpense[] = [
  {
    id: 'x-m-001', applicantId: 'e-m-sales-1', withReceipt: false, steps: [],
    input: { date: '2026-11-25', category: 'train', payee: '架空鉄道', purpose: '取引先訪問(往復)', amount: 1_340, taxCategory: 'standard10', invoiceNumber: null },
  },
  {
    id: 'x-m-002', applicantId: 'e-m-sales-1', withReceipt: true, steps: [{ approve: 'e-m-sales-mgr', comment: '大口の取引先なので了承します' }],
    input: { date: '2026-11-20', category: 'entertainment', payee: 'レストラン見本亭', purpose: '取引先との会食(4 名)', amount: 68_200, taxCategory: 'standard10', invoiceNumber: 'T0000000000017' },
  },
  {
    id: 'x-m-003', applicantId: 'e-m-sales-2', withReceipt: true, steps: [{ approve: 'e-m-sales-mgr' }],
    input: { date: '2026-11-18', category: 'supplies', payee: 'ダミー文具店', purpose: '展示会用の名札ケース', amount: 2_980, taxCategory: 'standard10', invoiceNumber: null },
  },
  {
    id: 'x-m-004', applicantId: 'e-m-sales-2', withReceipt: false, steps: [{ return: 'e-m-sales-mgr', comment: '領収書の画像を付けてください' }],
    input: { date: '2026-11-15', category: 'taxi', payee: 'サンプル交通', purpose: '終電後の帰宅', amount: 4_620, taxCategory: 'standard10', invoiceNumber: null },
  },
  {
    id: 'x-m-005', applicantId: 'e-m-sales-1', withReceipt: true, steps: [{ approve: 'e-m-sales-mgr' }, { approve: 'e-m-acc' }],
    input: { date: '2026-11-05', category: 'books', payee: '書店ミホン', purpose: '業界の年鑑', amount: 5_500, taxCategory: 'standard10', invoiceNumber: 'T0000000000025' },
  },
  {
    id: 'x-m-006', applicantId: 'e-m-sales-1', withReceipt: false,
    input: { date: '2026-11-28', category: 'meeting', payee: '喫茶ダミー', purpose: '打ち合わせ時のコーヒー', amount: 1_200, taxCategory: 'reduced8', invoiceNumber: null },
  },
  {
    id: 'x-s-001', applicantId: 'e-s-staff', withReceipt: true, steps: [],
    input: { date: '2026-11-22', category: 'communication', payee: 'モバイル見本', purpose: '出張中のモバイル回線', amount: 3_300, taxCategory: 'standard10', invoiceNumber: 'T0000000000033' },
  },
  {
    id: 'x-s-002', applicantId: 'e-s-rep', withReceipt: true, steps: [],
    input: { date: '2026-11-21', category: 'supplies', payee: 'ダミー工具店', purpose: '作業用の手袋', amount: 1_650, taxCategory: 'standard10', invoiceNumber: null },
  },
]

/** 初期データの操作をした時刻(申請・承認の履歴に入る)。1 件ごと・1 操作ごとに 1 時間ずつずらす */
const SEED_BASE = Date.parse('2026-11-29T09:00:00+09:00')

function buildExpenses(): { expenses: Expense[]; files: StoredFile[] } {
  const expenses: Expense[] = []
  const files: StoredFile[] = []
  const who = (id: string) => EMPLOYEES.find((e) => e.id === id)!
  SEED_EXPENSES.forEach((s, i) => {
    const applicant = who(s.applicantId)
    const company = COMPANIES.find((c) => c.id === applicant.companyId)!
    let t = SEED_BASE + i * 4 * 3_600_000
    const at = () => new Date((t += 3_600_000))
    const receiptIds: string[] = []
    if (s.withReceipt) {
      const fileId = `f-${s.id}`
      files.push({ id: fileId, companyId: company.id, name: `領収書_${s.input.payee}.svg`, type: 'image/svg+xml', dataUrl: receiptSvg(s.input.payee, s.input.amount, s.input.date, s.input.invoiceNumber) })
      receiptIds.push(fileId)
    }
    const created = new Date(t).toISOString()
    let x: Expense = {
      id: s.id, companyId: company.id, applicantId: applicant.id, ...s.input, receiptIds,
      status: 'draft', route: [], currentStep: 0, history: [], createdAt: created, updatedAt: created,
    }
    if (s.steps) {
      x = submit(x, applicant, EMPLOYEES, company.settings, at())
      for (const step of s.steps) {
        x = 'approve' in step
          ? approve(x, who(step.approve), EMPLOYEES, at(), step.comment)
          : returnToApplicant(x, who(step.return), EMPLOYEES, at(), step.comment)
      }
    }
    expenses.push(x)
  })
  return { expenses, files }
}

export function seedData(): AppData {
  return {
    version: DATA_VERSION,
    companies: structuredClone(COMPANIES),
    employees: structuredClone(EMPLOYEES),
    expenses: buildExpenses().expenses,
  }
}

export function seedFiles(): StoredFile[] {
  return buildExpenses().files
}
