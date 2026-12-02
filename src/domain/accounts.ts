// ============================================================
// 勘定科目のマスタと、経費の種類 → 勘定科目の対応(会社ごとの設定)
//   借方: 経費の種類ごとの勘定科目。貸方: 立替は「未払金(補助: 社員名)」、法人カードは「未払金(補助: カード名)」が既定
// ============================================================
import type { ExpenseCategoryId } from './expense'

export interface Account {
  id: string
  /** 勘定科目コード(会計ソフトの番号。無ければ空) */
  code: string
  /** 勘定科目の名前(会計ソフトの科目名と合わせる) */
  name: string
}

export interface AccountSettings {
  accounts: Account[]
  /** 経費の種類 → 借方の勘定科目の ID */
  byCategory: Record<ExpenseCategoryId, string>
  /** 立替の貸方(社員に払う) */
  reimburseCredit: string
  /** 法人カード払いの貸方(カード会社に払う) */
  cardCredit: string
}

export const DEFAULT_ACCOUNT_SETTINGS: AccountSettings = {
  accounts: [
    { id: 'travel', code: '', name: '旅費交通費' },
    { id: 'meeting', code: '', name: '会議費' },
    { id: 'entertainment', code: '', name: '接待交際費' },
    { id: 'supplies', code: '', name: '消耗品費' },
    { id: 'communication', code: '', name: '通信費' },
    { id: 'books', code: '', name: '新聞図書費' },
    { id: 'misc', code: '', name: '雑費' },
    { id: 'payable', code: '', name: '未払金' },
  ],
  byCategory: {
    train: 'travel', taxi: 'travel', dailyAllowance: 'travel', lodging: 'travel',
    meeting: 'meeting', entertainment: 'entertainment', supplies: 'supplies', communication: 'communication', books: 'books', other: 'misc',
  },
  reimburseCredit: 'payable',
  cardCredit: 'payable',
}

export const accountOf = (s: AccountSettings, id: string): Account | undefined => s.accounts.find((a) => a.id === id)

/** 勘定科目の設定の確認(会社の設定の画面) */
export function validateAccountSettings(s: AccountSettings): { message: string }[] {
  const errors: { message: string }[] = []
  const names = new Set<string>()
  for (const a of s.accounts) {
    const name = a.name.trim()
    if (!name) errors.push({ message: '勘定科目の名前を入れてください' })
    else if (names.has(name)) errors.push({ message: `勘定科目「${name}」が重複しています` })
    names.add(name)
    if (!/^[0-9A-Za-z-]{0,10}$/.test(a.code)) errors.push({ message: `勘定科目「${name || '(名前なし)'}」のコードは英数字 10 文字までです` })
  }
  const exists = (id: string) => s.accounts.some((a) => a.id === id)
  for (const [cat, id] of Object.entries(s.byCategory)) if (!exists(id)) errors.push({ message: `経費の種類(${cat})の勘定科目がありません` })
  if (!exists(s.reimburseCredit)) errors.push({ message: '立替の貸方の勘定科目がありません' })
  if (!exists(s.cardCredit)) errors.push({ message: '法人カードの貸方の勘定科目がありません' })
  return errors
}
