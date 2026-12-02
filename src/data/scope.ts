// ============================================================
// 会社ごとの絞り込み。業務データを画面に出すときは、必ずここを通す(他の会社のデータを混ぜない)
// ============================================================
import type { AppData } from './schema'

export function inCompany<T extends { companyId: string }>(rows: readonly T[], companyId: string): T[] {
  return rows.filter((r) => r.companyId === companyId)
}

/** 1 社分の見え方 */
export function companyView(data: AppData, companyId: string) {
  const company = data.companies.find((c) => c.id === companyId) ?? null
  return {
    company,
    employees: company ? inCompany(data.employees, company.id) : [],
    expenses: company ? inCompany(data.expenses, company.id) : [],
    trips: company ? inCompany(data.trips, company.id) : [],
    cards: company ? inCompany(data.cards, company.id) : [],
    cardTransactions: company ? inCompany(data.cardTransactions, company.id) : [],
  }
}

export type CompanyView = ReturnType<typeof companyView>
