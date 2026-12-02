// ============================================================
// 電子帳簿保存法の画面: 検索・訂正の履歴・外した領収書を残す・入力期間の注意・使える人
// ============================================================
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from '@/App'
import { AppStateProvider } from '@/app/AppState'
import { createMemoryRepository } from '@/data/repository'
import { seedData, seedFiles } from '@/data/seed'
import type { AppData } from '@/data/schema'

afterEach(() => { cleanup(); localStorage.clear(); window.location.hash = '' })

const renderApp = (repo = createMemoryRepository()) => {
  render(<AppStateProvider repo={repo}><App /></AppStateProvider>)
  return repo
}
const actAs = async (employeeId: string) => fireEvent.change(await screen.findByLabelText('操作する人'), { target: { value: employeeId } })
const go = (hash: string) => { window.location.hash = hash }
const saved = async (repo: ReturnType<typeof createMemoryRepository>) => (await repo.load()) as AppData

describe('電子帳簿の検索', () => {
  it('取引先と金額の範囲を組み合わせて探す。訂正のある申請には印', async () => {
    renderApp()
    await actAs('e-m-acc')
    fireEvent.click(screen.getByRole('link', { name: '電子帳簿' }))
    fireEvent.change(await screen.findByLabelText('取引先(一部でよい)'), { target: { value: 'ﾀﾞﾐｰ' } }) // 半角で探しても見つかる
    fireEvent.change(screen.getByLabelText('金額(から)'), { target: { value: '1,000' } })
    const results = (await screen.findByRole('heading', { name: /見つかった取引\(1 件/ })).closest('section')!
    expect(within(results).getByText('ダミー文具店')).toBeTruthy()
    expect(within(results).getByText('訂正あり')).toBeTruthy()
    // 申請していない下書き(喫茶ダミーの打ち合わせ・x-m-006)は出ない
    fireEvent.change(screen.getByLabelText('金額(から)'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('取引先(一部でよい)'), { target: { value: '喫茶' } })
    const r2 = (await screen.findByRole('heading', { name: /見つかった取引/ })).closest('section')!
    expect(within(r2).queryByText('打ち合わせ')).toBeNull()
  })

  it('範囲が逆なら知らせる', async () => {
    renderApp()
    await actAs('e-m-acc')
    go('#/records')
    fireEvent.change(await screen.findByLabelText('取引日(から)'), { target: { value: '2026-12-01' } })
    fireEvent.change(screen.getByLabelText('取引日(まで)'), { target: { value: '2026-11-01' } })
    expect(await screen.findByText('取引日の範囲が逆です')).toBeTruthy()
  })

  it('経理でも管理者でもない人には、メニューが出ない', async () => {
    renderApp()
    await actAs('e-m-sales-1')
    await waitFor(() => expect(screen.queryByRole('link', { name: '電子帳簿' })).toBeNull())
    go('#/records')
    expect(await screen.findByText(/経理の担当と管理者が使う画面です/)).toBeTruthy()
  })
})

describe('訂正の履歴', () => {
  it('初期データ: 差し戻しのあとに直した申請は、訂正の履歴が見られる', async () => {
    renderApp()
    await actAs('e-m-acc')
    go('#/expenses/x-m-003')
    const card = (await screen.findByRole('heading', { name: '訂正の履歴(1 回)' })).closest('section')!
    expect(within(card).getByText('金額: 「2,980 円」→「2,890 円」')).toBeTruthy()
    expect(await within(card).findByText(/領収書を付けた: 領収書_喫茶ダミー\.svg/)).toBeTruthy() // ファイル名は読み込んでから出る
  })

  it('申請し直す前に直すと履歴に残り、外した領収書の画像も消えずに見られる', async () => {
    const repo = renderApp()
    await actAs('e-m-sales-1')
    go('#/expenses/x-m-001')
    fireEvent.click(await screen.findByRole('button', { name: '取り下げる' }))
    await screen.findByText('取り下げました(下書きに戻りました)')
    fireEvent.click(screen.getByRole('link', { name: '直す' }))
    const l2 = within(await screen.findByRole('group', { name: '明細 2' }))
    fireEvent.change(l2.getByLabelText('金額(税込)'), { target: { value: '1900' } })
    fireEvent.click(await l2.findByRole('button', { name: /^領収書_.*を外す$/ }))
    fireEvent.click(screen.getByRole('button', { name: '下書き保存' }))
    expect(await screen.findByText('下書きを保存しました')).toBeTruthy()

    const card = (await screen.findByRole('heading', { name: '訂正の履歴(1 回)' })).closest('section')!
    expect(within(card).getByText('金額: 「1,800 円」→「1,900 円」')).toBeTruthy()
    expect(await within(card).findByText(/領収書を外した: 領収書_サンプル交通\.svg/)).toBeTruthy()
    expect(within(card).getByText('訂正で外した領収書(記録として残しています)')).toBeTruthy()
    // 画像は保存先に残っている
    expect(await repo.getFiles(['f-x-m-001-2'])).toHaveLength(1)
    // 消すボタンは出ない
    expect(screen.queryByRole('button', { name: '下書きを消す' })).toBeNull()
    expect((await saved(repo)).expenses.find((x) => x.id === 'x-m-001')!.revisions).toHaveLength(1)
  })

  it('入力期間(取引日から 2 か月と 7 営業日)を過ぎて付けた領収書には注意を出す', async () => {
    const data = seedData()
    const files = seedFiles()
    // 書籍の領収書(取引日 2026-11-05)を、2027-02-01 に付けたことにする
    const f = files.find((x) => x.id === 'f-x-m-005-1')!
    f.addedAt = '2027-02-01T03:00:00.000Z'
    renderApp(createMemoryRepository(data, files))
    await actAs('e-m-sales-1')
    go('#/expenses/x-m-005')
    expect(await screen.findByText(/入力期間\(取引日から 2 か月と 7 営業日・2027\/01\/14 まで\)を過ぎて付けられています/)).toBeTruthy()
  })
})
