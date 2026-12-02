// ============================================================
// 業務データの型(会社・社員・会社の設定)
//   どの業務データも companyId を持つ。読むときは必ず会社で絞る(src/data/scope.ts)
// ============================================================
import { DEFAULT_TRAVEL_POLICY, type TravelPolicy } from './travel'
import { DEFAULT_ACCOUNT_SETTINGS, type AccountSettings } from './accounts'

export interface Company {
  id: string
  name: string
  settings: CompanySettings
}

/** 会社ごとの設定 */
export interface CompanySettings {
  /** この金額(税込・円)以上の申請は、上長の上長の承認も要る */
  upperApprovalThreshold: number
  /** インボイスの少額特例(税込 1 万円未満は適格請求書なしで控除)の対象の会社か */
  smallAmountSpecial: boolean
  /** 旅費規程(旅費の区分ごとの日当・宿泊費、日帰りの日当の割合) */
  travel: TravelPolicy
  /** 勘定科目のマスタと、経費の種類 → 勘定科目の対応(仕訳に使う) */
  accounts: AccountSettings
}

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  upperApprovalThreshold: 50_000,
  smallAmountSpecial: true,
  travel: structuredClone(DEFAULT_TRAVEL_POLICY),
  accounts: structuredClone(DEFAULT_ACCOUNT_SETTINGS),
}

export interface Employee {
  id: string
  companyId: string
  name: string
  /** 役職(画面に出す名前) */
  title: string
  /** 旅費の区分(旅費規程の区分の ID。日当・宿泊費が決まる)。無ければ規程の最後の区分 */
  travelGradeId: string | null
  /** 上長の社員 ID。承認の「上長」の段はこの人に回る。いなければ null */
  managerId: string | null
  /** 経理の担当か(経理の確認・仕訳 CSV) */
  isAccounting: boolean
  /** 管理者か(会社の設定・マスタの変更) */
  isAdmin: boolean
}

/** 画面で見せる役割。申請者は全員。上長は部下がいる人、経理・管理者はフラグで決まる */
export type RoleLabel = '申請者' | '上長' | '経理' | '管理者'

export function rolesOf(employee: Employee, all: readonly Employee[]): RoleLabel[] {
  const roles: RoleLabel[] = ['申請者']
  if (all.some((e) => e.managerId === employee.id && e.companyId === employee.companyId)) roles.push('上長')
  if (employee.isAccounting) roles.push('経理')
  if (employee.isAdmin) roles.push('管理者')
  return roles
}
