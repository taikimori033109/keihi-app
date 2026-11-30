// ============================================================
// 会社の設定の確認と変更(管理者だけが変えられる)
// ============================================================
import type { CompanySettings, Employee } from './types'

export const THRESHOLD_MAX = 10_000_000

export interface SettingsError { field: keyof CompanySettings; message: string }

export function validateSettings(s: CompanySettings): SettingsError[] {
  const errors: SettingsError[] = []
  if (!Number.isInteger(s.upperApprovalThreshold) || s.upperApprovalThreshold < 1 || s.upperApprovalThreshold > THRESHOLD_MAX) {
    errors.push({ field: 'upperApprovalThreshold', message: '金額は 1 円から 1,000 万円までの整数で入れてください' })
  }
  return errors
}

/** 設定を変えられる人か(その会社の管理者) */
export const canEditSettings = (actor: Employee, companyId: string): boolean => actor.isAdmin && actor.companyId === companyId
