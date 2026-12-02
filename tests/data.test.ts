// ============================================================
// データの層: 版の変換・保存先・書き出し / 読み込み・初期データ・会社ごとの絞り込み
// ============================================================
import { describe, expect, it } from 'vitest'
import { DATA_VERSION, DataFormatError, migrate } from '@/data/schema'
import { createIndexedDbRepository, createMemoryRepository } from '@/data/repository'
import { exportJson, importJson } from '@/data/transfer'
import { seedData, seedFiles } from '@/data/seed'
import { companyView, inCompany } from '@/data/scope'
import { DEFAULT_COMPANY_SETTINGS, rolesOf } from '@/domain/types'
import { DEFAULT_TRAVEL_POLICY } from '@/domain/travel'
import { DEFAULT_ACCOUNT_SETTINGS } from '@/domain/accounts'
import { expenseReceiptIds } from '@/domain/expense'
import type { StoredFile } from '@/data/schema'

describe('migrate(版の変換)', () => {
  it('今の版のデータはそのまま通る', () => {
    expect(migrate(seedData())).toEqual(seedData())
  })
  it('版 2 の立替経費は、中身を明細 1 件にし、目的を件名にする(ほかの値は残す)', () => {
    const v2x = {
      id: 'x1', companyId: 'c1', applicantId: 'e1', date: '2026-11-01', category: 'train', payee: '架空鉄道', purpose: '訪問',
      amount: 500, taxCategory: 'standard10', invoiceNumber: null, receiptIds: ['f1'], status: 'pending',
      route: [{ kind: 'accounting', approverId: null }], currentStep: 0, history: [], createdAt: 'a', updatedAt: 'b',
    }
    const v2 = { version: 2, companies: [{ id: 'c1', name: '会社', settings: DEFAULT_COMPANY_SETTINGS }], employees: [], expenses: [v2x] }
    expect(migrate(v2).expenses).toEqual([{
      id: 'x1', companyId: 'c1', applicantId: 'e1', title: '訪問', status: 'pending',
      route: [{ kind: 'accounting', approverId: null }], currentStep: 0, history: [], createdAt: 'a', updatedAt: 'b',
      lines: [{ id: 'x1-1', date: '2026-11-01', category: 'train', payee: '架空鉄道', memo: '', amount: 500, taxCategory: 'standard10', invoiceNumber: null, receiptIds: ['f1'], cardId: null }],
      tripId: null,
      journalExportedAt: null,
      revisions: [],
    }])
  })
  it('版 3 は、会社に既定の旅費規程、社員に旅費の区分(未設定)、立替経費に出張なし、出張申請を空で足す', () => {
    const v3 = {
      version: 3,
      companies: [{ id: 'c1', name: '会社', settings: { upperApprovalThreshold: 30_000, smallAmountSpecial: false } }],
      employees: [{ id: 'e1', companyId: 'c1', name: '社員', title: '一般', managerId: null, isAccounting: false, isAdmin: false }],
      expenses: [{ id: 'x1', companyId: 'c1', title: 't', lines: [] }],
    }
    const d = migrate(v3)
    expect(d.companies[0].settings).toEqual({ upperApprovalThreshold: 30_000, smallAmountSpecial: false, travel: DEFAULT_TRAVEL_POLICY, accounts: DEFAULT_ACCOUNT_SETTINGS })
    expect(d.employees[0].travelGradeId).toBeNull()
    expect(d.expenses[0].tripId).toBeNull()
    expect(d.trips).toEqual([])
  })
  it('版 4 は、申請の明細をすべて立替(cardId なし)にし、カードとカードの明細を空で足す', () => {
    const v4 = {
      version: 4, companies: [], employees: [], trips: [],
      expenses: [{ id: 'x1', companyId: 'c1', title: 't', lines: [{ id: 'l1', amount: 100 }], tripId: null }],
    }
    const d = migrate(v4)
    expect(d.expenses[0].lines[0]).toEqual({ id: 'l1', amount: 100, cardId: null })
    expect(d.cards).toEqual([])
    expect(d.cardTransactions).toEqual([])
  })
  it('版 5 は、会社に既定の勘定科目を入れ、申請を「仕訳はまだ書き出していない」にする', () => {
    const v5 = {
      version: 5, employees: [], trips: [], cards: [], cardTransactions: [],
      companies: [{ id: 'c1', name: '会社', settings: { upperApprovalThreshold: 1, smallAmountSpecial: true, travel: DEFAULT_TRAVEL_POLICY } }],
      expenses: [{ id: 'x1', companyId: 'c1', title: 't', lines: [], tripId: null }],
    }
    const d = migrate(v5)
    expect(d.companies[0].settings.accounts).toEqual(DEFAULT_ACCOUNT_SETTINGS)
    expect(d.expenses[0].journalExportedAt).toBeNull()
  })
  it('版 6 は、申請に訂正の履歴(空)を足す', () => {
    const v6 = { version: 6, companies: [], employees: [], trips: [], cards: [], cardTransactions: [], expenses: [{ id: 'x1', title: 't', lines: [] }] }
    expect(migrate(v6).expenses[0].revisions).toEqual([])
  })
  it('版 1 は、会社に既定の設定を入れ、立替経費を空で足して今の版にする', () => {
    const v1 = { version: 1, companies: [{ id: 'c1', name: '会社' }], employees: [] }
    expect(migrate(v1)).toEqual({
      version: DATA_VERSION,
      companies: [{ id: 'c1', name: '会社', settings: DEFAULT_COMPANY_SETTINGS }],
      employees: [],
      expenses: [],
      trips: [],
      cards: [],
      cardTransactions: [],
    })
  })
  it('形が違う・版がない・新しすぎる版・立替経費や出張申請の一覧が無いものは DataFormatError', () => {
    for (const bad of [null, 1, [], {}, { version: 0 }, { version: 1.5, companies: [], employees: [] }, { version: 1 }, { version: 2, companies: [], employees: [] }, { version: 4, companies: [], employees: [], expenses: [] }, { version: 5, companies: [], employees: [], expenses: [], trips: [] }, { version: DATA_VERSION + 1, companies: [], employees: [], expenses: [], trips: [], cards: [], cardTransactions: [] }]) {
      expect(() => migrate(bad), JSON.stringify(bad)).toThrow(DataFormatError)
    }
  })
})

describe('保存先(Repository)', () => {
  for (const [name, make] of [['メモリ', () => createMemoryRepository()], ['IndexedDB', () => createIndexedDbRepository(`test-${Math.random()}`)]] as const) {
    it(`${name}: 保存して読み直せる。消せば null。読んだ値を書き換えても保存先は変わらない`, async () => {
      const repo = make()
      expect(await repo.load()).toBeNull()
      const data = seedData()
      await repo.save(data)
      const loaded = (await repo.load()) as ReturnType<typeof seedData>
      expect(loaded).toEqual(data)
      loaded.companies[0].name = '書き換え'
      expect(((await repo.load()) as ReturnType<typeof seedData>).companies[0].name).toBe(data.companies[0].name)
      await repo.clear()
      expect(await repo.load()).toBeNull()
    })
    it(`${name}: ファイルを 1 件ずつ保存・取得・削除・入れ替えできる。clear でファイルも消える`, async () => {
      const repo = make()
      const f = (id: string): StoredFile => ({ id, companyId: 'c', name: `${id}.png`, type: 'image/png', dataUrl: 'data:image/png;base64,AA==', addedAt: null })
      await repo.putFile(f('a'))
      await repo.putFile(f('b'))
      expect((await repo.getFiles(['b', 'nope', 'a'])).map((x) => x.id)).toEqual(['b', 'a'])
      await repo.deleteFiles(['a'])
      expect((await repo.allFiles()).map((x) => x.id)).toEqual(['b'])
      await repo.replaceFiles([f('c'), f('d')])
      expect((await repo.allFiles()).map((x) => x.id).sort()).toEqual(['c', 'd'])
      await repo.save(seedData())
      await repo.clear()
      expect(await repo.allFiles()).toEqual([])
    })
  }
})

describe('書き出し・読み込み', () => {
  it('書き出した JSON を読み込むと、同じデータとファイルに戻る', () => {
    const data = seedData()
    const files = seedFiles()
    expect(importJson(exportJson(data, files))).toEqual({ data, files })
  })
  it('ファイルの無い書き出し(版 1 のころ)も読める。知らない会社のファイル・形の壊れたファイルは捨てる', () => {
    const v1 = { version: 1, companies: [{ id: 'c1', name: '会社' }], employees: [] }
    expect(importJson(JSON.stringify({ app: 'keihi-app', data: v1 })).files).toEqual([])
    const good = { id: 'f1', companyId: 'c1', name: 'a.png', type: 'image/png', dataUrl: 'data:image/png;base64,AA==' }
    const files = [good, { ...good, id: 'f2', companyId: 'other' }, { ...good, id: 'f3', dataUrl: 'https://example.com/a.png' }, { id: 'f4' }]
    expect(importJson(JSON.stringify({ app: 'keihi-app', data: v1, files })).files).toEqual([{ ...good, addedAt: null }]) // 付けた日時が無い古いファイルは null
  })
  it('JSON でない・このアプリの書き出しでない・中身が壊れているときは DataFormatError(理由つき)', () => {
    expect(() => importJson('{')).toThrow('JSON として読めません')
    expect(() => importJson(JSON.stringify({ app: 'other', data: seedData() }))).toThrow('このアプリで書き出したファイルではありません')
    expect(() => importJson(JSON.stringify({ app: 'keihi-app', data: { version: 1 } }))).toThrow(DataFormatError)
  })
})

describe('初期データ', () => {
  const data = seedData()
  it('ID は重複しない。社員の会社は実在する。上長は同じ会社の社員', () => {
    const ids = [...data.companies.map((c) => c.id), ...data.employees.map((e) => e.id)]
    expect(new Set(ids).size).toBe(ids.length)
    for (const e of data.employees) {
      expect(data.companies.some((c) => c.id === e.companyId), e.id).toBe(true)
      if (e.managerId) expect(data.employees.find((m) => m.id === e.managerId)?.companyId, e.id).toBe(e.companyId)
    }
  })
  it('立替経費の申請者・承認者・添付ファイルは、同じ会社のもの', () => {
    const files = seedFiles()
    for (const x of data.expenses) {
      const sameCompany = (id: string | null) => id === null || data.employees.find((e) => e.id === id)?.companyId === x.companyId
      expect(sameCompany(x.applicantId), x.id).toBe(true)
      expect(x.route.every((s) => sameCompany(s.approverId)), x.id).toBe(true)
      expect(x.history.every((h) => sameCompany(h.actorId)), x.id).toBe(true)
      for (const r of expenseReceiptIds(x)) expect(files.find((f) => f.id === r)?.companyId, `${x.id} ${r}`).toBe(x.companyId)
    }
  })
  it('カードの名義人・カードの明細・カード払いの明細は、同じ会社のもの。カード払いの明細は名義人の申請', () => {
    for (const c of data.cards) expect(data.employees.find((e) => e.id === c.holderId)?.companyId, c.id).toBe(c.companyId)
    for (const t of data.cardTransactions) expect(data.cards.find((c) => c.id === t.cardId)?.companyId, t.id).toBe(t.companyId)
    for (const x of data.expenses) for (const l of x.lines) {
      if (!l.cardId) continue
      const card = data.cards.find((c) => c.id === l.cardId)
      expect(card?.companyId, l.id).toBe(x.companyId)
      expect(card?.holderId, l.id).toBe(x.applicantId)
    }
  })
  it('立替経費は、下書き・承認待ち・差し戻し・承認済みがそろっている', () => {
    expect(new Set(data.expenses.map((x) => x.status))).toEqual(new Set(['draft', 'pending', 'returned', 'approved']))
  })
  it('どの会社にも、上長と経理と管理者がいる(承認の流れを最後までたどれる)', () => {
    for (const c of data.companies) {
      const emps = inCompany(data.employees, c.id)
      const roles = emps.flatMap((e) => rolesOf(e, emps))
      for (const r of ['上長', '経理', '管理者'] as const) expect(roles, `${c.name}: ${r}`).toContain(r)
    }
  })
})

describe('会社ごとの絞り込み', () => {
  it('ある会社の見え方には、その会社の社員しか入らない', () => {
    const data = seedData()
    for (const c of data.companies) {
      const v = companyView(data, c.id)
      expect(v.company?.id).toBe(c.id)
      expect(v.employees.length).toBeGreaterThan(0)
      expect(v.employees.every((e) => e.companyId === c.id)).toBe(true)
      expect(v.expenses.length).toBeGreaterThan(0)
      expect(v.expenses.every((x) => x.companyId === c.id)).toBe(true)
    }
  })
  it('無い会社なら、会社も社員も無い', () => {
    expect(companyView(seedData(), 'nope')).toEqual({ company: null, employees: [], expenses: [], trips: [], cards: [], cardTransactions: [] })
  })
})

describe('役割', () => {
  it('部下がいれば上長。他の会社の部下は数えない', () => {
    const data = seedData()
    const mgr = data.employees.find((e) => e.id === 'e-m-sales-mgr')!
    expect(rolesOf(mgr, data.employees)).toEqual(['申請者', '上長'])
    const staff = data.employees.find((e) => e.id === 'e-m-sales-1')!
    expect(rolesOf(staff, data.employees)).toEqual(['申請者'])
    expect(rolesOf(mgr, data.employees.map((e) => (e.managerId === mgr.id ? { ...e, companyId: 'other' } : e)))).toEqual(['申請者'])
  })
})
