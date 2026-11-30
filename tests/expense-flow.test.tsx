// ============================================================
// 立替経費の画面: 申請 → 上長 → 経理 の流れ・差し戻し・会社ごとの分離・データの版の変換
// ============================================================
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from '@/App'
import { AppStateProvider } from '@/app/AppState'
import { createMemoryRepository } from '@/data/repository'
import { seedData } from '@/data/seed'
import type { AppData } from '@/data/schema'

afterEach(() => { cleanup(); localStorage.clear(); window.location.hash = '' })

const renderApp = (repo = createMemoryRepository()) => {
  render(<AppStateProvider repo={repo}><App /></AppStateProvider>)
  return repo
}
const actAs = async (employeeId: string) => fireEvent.change(await screen.findByLabelText('操作する人'), { target: { value: employeeId } })
const go = (hash: string) => { window.location.hash = hash }
const saved = async (repo: ReturnType<typeof createMemoryRepository>) => (await repo.load()) as AppData

describe('立替経費の流れ', () => {
  it('部員が申請 → 上長が承認 → 経理が承認 で承認済みになり、保存される', async () => {
    const repo = renderApp()
    await actAs('e-m-sales-2')
    fireEvent.click(screen.getByRole('link', { name: '立替経費' }))
    fireEvent.click(await screen.findByRole('link', { name: '新しく申請する' }))

    fireEvent.change(await screen.findByLabelText('支払った日'), { target: { value: '2026-11-01' } })
    fireEvent.change(screen.getByLabelText('種類'), { target: { value: 'supplies' } })
    fireEvent.change(screen.getByLabelText('支払先'), { target: { value: 'テスト商店' } })
    fireEvent.change(screen.getByLabelText('目的'), { target: { value: 'テスト用の文具' } })
    fireEvent.change(screen.getByLabelText('金額(税込)'), { target: { value: '１１,０００' } })
    fireEvent.change(screen.getByLabelText('登録番号(適格請求書)'), { target: { value: 't0000000000041' } })
    // 入力しながら、控除の見込みが出る
    expect(screen.getByText('適格請求書(100%)')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '申請する' }))

    expect(await screen.findByText('申請しました')).toBeTruthy()
    const x = (await saved(repo)).expenses.find((e) => e.payee === 'テスト商店')!
    expect(x).toMatchObject({ status: 'pending', amount: 11_000, invoiceNumber: 'T0000000000041', applicantId: 'e-m-sales-2' })
    expect(x.route.map((s) => s.kind)).toEqual(['manager', 'accounting'])

    await actAs('e-m-sales-mgr')
    fireEvent.click(screen.getByRole('link', { name: /^承認/ }))
    fireEvent.click(await screen.findByRole('link', { name: 'テスト商店' }))
    fireEvent.click(await screen.findByRole('button', { name: '承認する' }))
    expect(await screen.findByText('承認しました')).toBeTruthy()

    await actAs('e-m-acc')
    go(`#/expenses/${x.id}`)
    fireEvent.click(await screen.findByRole('button', { name: '承認する' }))
    expect(await screen.findByText('承認しました')).toBeTruthy()
    await waitFor(async () => expect((await saved(repo)).expenses.find((e) => e.id === x.id)?.status).toBe('approved'))
    expect(screen.queryByRole('button', { name: '承認する' })).toBeNull()
  })

  it('申請するとき入力に問題があれば、欄ごとに理由を出して申請しない', async () => {
    const repo = renderApp()
    await actAs('e-m-sales-1')
    go('#/expenses/new')
    fireEvent.change(await screen.findByLabelText('登録番号(適格請求書)'), { target: { value: 'T123' } })
    fireEvent.click(screen.getByRole('button', { name: '申請する' }))
    expect(await screen.findByText('支払先を入れてください')).toBeTruthy()
    expect(screen.getByText('登録番号は T と 13 桁の数字です')).toBeTruthy()
    expect((await saved(repo)).expenses).toHaveLength(seedData().expenses.length)
  })

  it('差し戻しには理由が要る。差し戻すと申請者の一覧に知らせが出る', async () => {
    renderApp()
    await actAs('e-m-sales-mgr')
    go('#/expenses/x-m-001')
    fireEvent.click(await screen.findByRole('button', { name: '差し戻す' }))
    expect(await screen.findByText('差し戻す理由を入れてください')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('コメント(差し戻すときは必須)'), { target: { value: '片道か往復か書いてください' } })
    fireEvent.click(screen.getByRole('button', { name: '差し戻す' }))
    expect(await screen.findByText('差し戻しました')).toBeTruthy()

    await actAs('e-m-sales-1')
    go('#/expenses')
    expect(await screen.findByText(/差し戻された申請が 1 件あります/)).toBeTruthy()
  })

  it('承認のメニューに、自分の番の件数が出る', async () => {
    renderApp()
    await actAs('e-m-sales-mgr')
    // 初期データ: 部長の番は x-m-001(電車)だけ
    expect(await screen.findByLabelText('あなたの番 1 件')).toBeTruthy()
    await actAs('e-m-ceo')
    expect(await screen.findByLabelText('あなたの番 1 件')).toBeTruthy() // x-m-002(5 万円以上の会食)
    await actAs('e-m-sales-1')
    await waitFor(() => expect(screen.queryByLabelText(/あなたの番/)).toBeNull())
  })

  it('取り下げると下書きに戻り、下書きは消せる', async () => {
    const repo = renderApp()
    await actAs('e-m-sales-1')
    go('#/expenses/x-m-001')
    fireEvent.click(await screen.findByRole('button', { name: '取り下げる' }))
    expect(await screen.findByText('取り下げました(下書きに戻りました)')).toBeTruthy()
    window.confirm = () => true
    fireEvent.click(screen.getByRole('button', { name: '下書きを消す' }))
    await waitFor(async () => expect((await saved(repo)).expenses.some((e) => e.id === 'x-m-001')).toBe(false))
  })

  it('ほかの会社の申請は、URL を直接開いても見えない', async () => {
    renderApp()
    fireEvent.change(await screen.findByLabelText('会社'), { target: { value: 'c-sample' } })
    go('#/expenses/x-m-005')
    expect(await screen.findByText(/申請が見つかりません/)).toBeTruthy()
  })

  it('経理の担当には、会社の全申請が出る(ほかの会社の申請は出ない)', async () => {
    renderApp()
    await actAs('e-m-acc')
    go('#/approvals')
    const all = (await screen.findByRole('heading', { name: '会社の申請(下書きを除く)' })).closest('section')!
    expect(within(all).getByText('レストラン見本亭')).toBeTruthy()
    expect(within(all).queryByText('喫茶ダミー')).toBeNull() // 下書き
    expect(within(all).queryByText('モバイル見本')).toBeNull() // 別の会社
  })
})

describe('データの版の変換(画面から)', () => {
  it('版 1 で保存されていたデータは、版 2 に変換して保存し直す', async () => {
    const v1 = { version: 1, companies: [{ id: 'c1', name: '旧データの会社' }], employees: [{ id: 'e1', companyId: 'c1', name: '旧 社員', title: '社員', managerId: null, isAccounting: true, isAdmin: true }] }
    const repo = renderApp(createMemoryRepository(v1))
    expect(await screen.findByRole('heading', { name: '旧データの会社' })).toBeTruthy()
    await waitFor(async () => expect((await saved(repo)).version).toBe(2))
    expect((await saved(repo)).expenses).toEqual([])
  })

  it('どの申請からも使われていないファイルは、読み込みのときに消す', async () => {
    const orphan = { id: 'f-orphan', companyId: 'c-mihon', name: 'a.png', type: 'image/png', dataUrl: 'data:image/png;base64,AA==' }
    const repo = createMemoryRepository(seedData(), [orphan])
    renderApp(repo)
    await screen.findByRole('heading', { name: '株式会社ミホン商事' })
    await waitFor(async () => expect(await repo.getFiles(['f-orphan'])).toEqual([]))
  })
})
