// ============================================================
// 立替経費の画面: 申請 → 上長 → 経理 の流れ・差し戻し・会社ごとの分離・データの版の変換
// ============================================================
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from '@/App'
import { AppStateProvider } from '@/app/AppState'
import { createMemoryRepository } from '@/data/repository'
import { seedData } from '@/data/seed'
import { DATA_VERSION, type AppData } from '@/data/schema'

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

    fireEvent.change(await screen.findByLabelText('目的(件名)'), { target: { value: 'テスト用の文具' } })
    const l1 = within(screen.getByRole('group', { name: '明細 1' }))
    fireEvent.change(l1.getByLabelText('支払った日'), { target: { value: '2026-11-01' } })
    fireEvent.change(l1.getByLabelText('種類'), { target: { value: 'supplies' } })
    fireEvent.change(l1.getByLabelText('支払先'), { target: { value: 'テスト商店' } })
    fireEvent.change(l1.getByLabelText('金額(税込)'), { target: { value: '１１,０００' } })
    fireEvent.change(l1.getByLabelText('登録番号(適格請求書)'), { target: { value: 't0000000000041' } })
    // 入力しながら、明細ごとの控除が出る
    expect(l1.getByText('控除: 適格請求書 100%')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '申請する' }))

    expect(await screen.findByText('申請しました')).toBeTruthy()
    const x = (await saved(repo)).expenses.find((e) => e.title === 'テスト用の文具')!
    expect(x).toMatchObject({ status: 'pending', applicantId: 'e-m-sales-2' })
    expect(x.lines).toMatchObject([{ payee: 'テスト商店', amount: 11_000, invoiceNumber: 'T0000000000041', category: 'supplies' }])
    expect(x.route.map((s) => s.kind)).toEqual(['manager', 'accounting'])

    await actAs('e-m-sales-mgr')
    fireEvent.click(screen.getByRole('link', { name: /^承認/ }))
    fireEvent.click(await screen.findByRole('link', { name: 'テスト用の文具' }))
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
    fireEvent.change(within(await screen.findByRole('group', { name: '明細 1' })).getByLabelText('登録番号(適格請求書)'), { target: { value: 'T123' } })
    fireEvent.click(screen.getByRole('button', { name: '申請する' }))
    expect(await screen.findByText('目的(件名)を入れてください')).toBeTruthy()
    expect(screen.getByText('明細 1: 支払先を入れてください')).toBeTruthy()
    expect(screen.getByText('明細 1: 登録番号は T と 13 桁の数字です')).toBeTruthy()
    expect((await saved(repo)).expenses).toHaveLength(seedData().expenses.length)
  })

  it('明細を足すと合計で承認経路が変わる。外すと元に戻る', async () => {
    const repo = renderApp()
    await actAs('e-m-sales-1')
    go('#/expenses/new')
    fireEvent.change(await screen.findByLabelText('目的(件名)'), { target: { value: '大阪出張の交通費' } })
    const fill = (n: number, payee: string, amount: string) => {
      const g = within(screen.getByRole('group', { name: `明細 ${n}` }))
      fireEvent.change(g.getByLabelText('支払先'), { target: { value: payee } })
      fireEvent.change(g.getByLabelText('金額(税込)'), { target: { value: amount } })
      fireEvent.change(g.getByLabelText('支払った日'), { target: { value: '2026-11-10' } })
    }
    fill(1, '架空鉄道', '30000')
    const route = () => screen.getByRole('list', { name: '承認経路' }).textContent
    expect(route()).not.toContain('上長の上長')
    fireEvent.click(screen.getByRole('button', { name: '明細を足す' }))
    fill(2, '架空鉄道', '25000')
    expect(route()).toContain('上長の上長')
    expect(screen.getByText('55,000 円')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '明細 2 を外す' }))
    expect(screen.queryByRole('group', { name: '明細 2' })).toBeNull()
    expect(route()).not.toContain('上長の上長')
    fireEvent.click(screen.getByRole('button', { name: '明細を足す' }))
    fill(2, 'サンプル交通', '2000')
    fireEvent.click(screen.getByRole('button', { name: '下書き保存' }))
    expect(await screen.findByText('下書きを保存しました')).toBeTruthy()
    const x = (await saved(repo)).expenses.find((e) => e.title === '大阪出張の交通費')!
    expect(x.lines.map((l) => [l.payee, l.amount])).toEqual([['架空鉄道', 30_000], ['サンプル交通', 2_000]])
    expect(screen.getByRole('listitem', { name: '明細 2' }).textContent).toContain('サンプル交通')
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
    // 初期データ: 部長の番は x-m-001(横浜の訪問)・x-m-007(大阪の出張精算)・t-m-002(名古屋の出張申請)
    expect(await screen.findByLabelText('あなたの番 3 件')).toBeTruthy()
    await actAs('e-m-ceo')
    expect(await screen.findByLabelText('あなたの番 1 件')).toBeTruthy() // x-m-002(5 万円以上の会食)
    await actAs('e-m-sales-1')
    await waitFor(() => expect(screen.queryByLabelText(/あなたの番/)).toBeNull())
  })

  it('取り下げると下書きに戻る。一度申請したものは消せない(電子帳簿保存法)。申請していない下書きは消せる', async () => {
    const repo = renderApp()
    await actAs('e-m-sales-1')
    go('#/expenses/x-m-001')
    fireEvent.click(await screen.findByRole('button', { name: '取り下げる' }))
    expect(await screen.findByText('取り下げました(下書きに戻りました)')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '下書きを消す' })).toBeNull()
    go('#/expenses/x-m-006') // 申請したことの無い下書き
    window.confirm = () => true
    fireEvent.click(await screen.findByRole('button', { name: '下書きを消す' }))
    await waitFor(async () => expect((await saved(repo)).expenses.some((e) => e.id === 'x-m-006')).toBe(false))
    expect((await saved(repo)).expenses.find((e) => e.id === 'x-m-001')?.status).toBe('draft')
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
    expect(within(all).getByText('取引先との会食(4 名)')).toBeTruthy()
    expect(within(all).queryByText('打ち合わせ')).toBeNull() // 下書き
    expect(within(all).queryByText('出張中の通信')).toBeNull() // 別の会社
  })
})

describe('データの版の変換(画面から)', () => {
  it('版 1 で保存されていたデータは、今の版に変換して保存し直す', async () => {
    const v1 = { version: 1, companies: [{ id: 'c1', name: '旧データの会社' }], employees: [{ id: 'e1', companyId: 'c1', name: '旧 社員', title: '社員', managerId: null, isAccounting: true, isAdmin: true }] }
    const repo = renderApp(createMemoryRepository(v1))
    expect(await screen.findByRole('heading', { name: '旧データの会社' })).toBeTruthy()
    await waitFor(async () => expect((await saved(repo)).version).toBe(DATA_VERSION))
    expect((await saved(repo)).expenses).toEqual([])
  })

  it('どの申請からも使われていないファイルは、読み込みのときに消す', async () => {
    const orphan = { id: 'f-orphan', companyId: 'c-mihon', name: 'a.png', type: 'image/png', dataUrl: 'data:image/png;base64,AA==', addedAt: null }
    const repo = createMemoryRepository(seedData(), [orphan])
    renderApp(repo)
    await screen.findByRole('heading', { name: '株式会社ミホン商事' })
    await waitFor(async () => expect(await repo.getFiles(['f-orphan'])).toEqual([]))
  })
})
