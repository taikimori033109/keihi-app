// ============================================================
// いま操作している会社と社員(画面の状態)。ブラウザに覚えておく(読めない・書けない環境でも動く)
// ============================================================
import type { AppData } from '@/data/schema'
import { inCompany } from '@/data/scope'

export interface Session { companyId: string; employeeId: string }

const KEY = 'keihi-app:session'

export function loadSession(): Session | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Session> | null
    return v && typeof v.companyId === 'string' && typeof v.employeeId === 'string' ? { companyId: v.companyId, employeeId: v.employeeId } : null
  } catch {
    return null
  }
}

export function saveSession(s: Session): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* 覚えられなくても動く */ }
}

/** データに合う形に直す: 無い会社・別の会社の社員なら、その会社の最初の社員にする */
export function fixSession(data: AppData, s: Session | null): Session | null {
  const company = data.companies.find((c) => c.id === s?.companyId) ?? data.companies[0]
  if (!company) return null
  const employees = inCompany(data.employees, company.id)
  const employee = employees.find((e) => e.id === s?.employeeId) ?? employees[0]
  return employee ? { companyId: company.id, employeeId: employee.id } : null
}
