// ============================================================
// データの層: 版の変換・保存先・書き出し / 読み込み・初期データ・会社ごとの絞り込み
// ============================================================
import { describe, expect, it } from 'vitest'
import { DATA_VERSION, DataFormatError, migrate } from '@/data/schema'
import { createIndexedDbRepository, createMemoryRepository } from '@/data/repository'
import { exportJson, importJson } from '@/data/transfer'
import { seedData } from '@/data/seed'
import { companyView, inCompany } from '@/data/scope'
import { rolesOf } from '@/domain/types'

describe('migrate(版の変換)', () => {
  it('今の版のデータはそのまま通る', () => {
    expect(migrate(seedData())).toEqual(seedData())
  })
  it('形が違う・版がない・新しすぎる版は DataFormatError', () => {
    for (const bad of [null, 1, [], {}, { version: 0 }, { version: 1.5, companies: [], employees: [] }, { version: 1 }, { version: DATA_VERSION + 1, companies: [], employees: [] }]) {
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
  }
})

describe('書き出し・読み込み', () => {
  it('書き出した JSON を読み込むと、同じデータに戻る', () => {
    const data = seedData()
    expect(importJson(exportJson(data))).toEqual(data)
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
    }
  })
  it('無い会社なら、会社も社員も無い', () => {
    expect(companyView(seedData(), 'nope')).toEqual({ company: null, employees: [] })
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
