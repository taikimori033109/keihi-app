// ============================================================
// 出張の画面: 申請 → 承認 → 精算(日当・宿泊費が自動で入る)→ 概算との差・会社ごとの分離・旅費規程の変更
// ============================================================
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from '@/App'
import { AppStateProvider } from '@/app/AppState'
import { createMemoryRepository } from '@/data/repository'
import type { AppData } from '@/data/schema'

afterEach(() => { cleanup(); localStorage.clear(); window.location.hash = '' })

const renderApp = (repo = createMemoryRepository()) => {
  render(<AppStateProvider repo={repo}><App /></AppStateProvider>)
  return repo
}
const actAs = async (employeeId: string) => fireEvent.change(await screen.findByLabelText('操作する人'), { target: { value: employeeId } })
const go = (hash: string) => { window.location.hash = hash }
const saved = async (repo: ReturnType<typeof createMemoryRepository>) => (await repo.load()) as AppData

describe('出張の流れ', () => {
  it('申請 → 上長 → 経理 で承認され、精算すると日当・宿泊費が入り、交通費を足して申請できる', async () => {
    const repo = renderApp()
    await actAs('e-m-sales-2')
    fireEvent.click(screen.getByRole('link', { name: '出張' }))
    fireEvent.click(await screen.findByRole('link', { name: '出張を申請する' }))
    fireEvent.change(await screen.findByLabelText('行き先'), { target: { value: '福岡' } })
    fireEvent.change(screen.getByLabelText('目的'), { target: { value: '支店の打ち合わせ' } })
    fireEvent.change(screen.getByLabelText('出発日'), { target: { value: '2026-11-16' } })
    fireEvent.change(screen.getByLabelText('帰着日'), { target: { value: '2026-11-17' } })
    fireEvent.change(screen.getByLabelText('交通費の見込み(往復・円)'), { target: { value: '１０,０００' } })
    // 1 泊 2 日・一般: 日当 4,000 + 宿泊 10,000 + 交通 10,000 = 24,000(5 万円未満なので上長の上長は入らない)
    expect(screen.getByText('1 泊 2 日')).toBeTruthy()
    expect(screen.getByText('24,000 円')).toBeTruthy()
    expect(screen.getByRole('list', { name: '承認経路' }).textContent).not.toContain('上長の上長')
    fireEvent.click(screen.getByRole('button', { name: '申請する' }))
    expect(await screen.findByText('出張を申請しました')).toBeTruthy()
    const trip = (await saved(repo)).trips.find((t) => t.destination === '福岡')!
    expect(trip).toMatchObject({ status: 'pending', transportEstimate: 10_000, startDate: '2026-11-16', endDate: '2026-11-17' })

    for (const approver of ['e-m-sales-mgr', 'e-m-acc']) {
      await actAs(approver)
      fireEvent.click(screen.getByRole('link', { name: /^承認/ }))
      const card = (await screen.findByRole('heading', { name: /あなたの番: 出張申請/ })).closest('section')!
      fireEvent.click(within(card).getByRole('link', { name: '福岡' }))
      fireEvent.click(await screen.findByRole('button', { name: '承認する' }))
      expect(await screen.findByText('承認しました')).toBeTruthy()
    }
    await waitFor(async () => expect((await saved(repo)).trips.find((t) => t.id === trip.id)?.status).toBe('approved'))

    await actAs('e-m-sales-2')
    go(`#/trips/${trip.id}`)
    fireEvent.click(await screen.findByRole('button', { name: '精算する' }))
    expect(await screen.findByText('精算を始めました。交通費などの明細を足して申請してください')).toBeTruthy()
    // 日当・宿泊費は直せない(入力欄が無い)
    const auto = screen.getByRole('region', { name: '明細 1' })
    expect(auto.textContent).toContain('出張日当')
    expect(within(auto).queryAllByRole('textbox')).toHaveLength(0)
    expect(screen.getByRole('region', { name: '明細 2' }).textContent).toContain('宿泊費(定額)')
    fireEvent.click(screen.getByRole('button', { name: '明細を足す' }))
    const l3 = within(screen.getByRole('group', { name: '明細 3' }))
    fireEvent.change(l3.getByLabelText('支払った日'), { target: { value: '2026-11-16' } })
    fireEvent.change(l3.getByLabelText('支払先'), { target: { value: '架空航空' } })
    fireEvent.change(l3.getByLabelText('金額(税込)'), { target: { value: '11000' } })
    fireEvent.click(screen.getByRole('button', { name: '申請する' }))
    expect(await screen.findByText('申請しました')).toBeTruthy()

    const x = (await saved(repo)).expenses.find((e) => e.tripId === trip.id)!
    expect(x).toMatchObject({ status: 'pending', title: '出張精算: 福岡' })
    expect(x.lines.map((l) => [l.category, l.amount])).toEqual([['dailyAllowance', 4_000], ['lodging', 10_000], ['train', 11_000]])
    // 出張の画面に、精算と概算との差(25,000 − 24,000)が出る。もう一度は精算できない
    go(`#/trips/${trip.id}`)
    expect(await screen.findByText('概算より 1,000 円 多い')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '精算する' })).toBeNull()
  })

  it('出張申請の入力に問題があれば、欄ごとに理由を出す', async () => {
    renderApp()
    go('#/trips/new')
    fireEvent.click(await screen.findByRole('button', { name: '申請する' }))
    expect(await screen.findByText('行き先を入れてください')).toBeTruthy()
    expect(screen.getByText('目的を入れてください')).toBeTruthy()
  })

  it('初期データ: 大阪の出張は精算中で、精算からも出張に戻れる', async () => {
    renderApp()
    await actAs('e-m-sales-1')
    go('#/trips/t-m-001')
    const link = await screen.findByRole('link', { name: '出張精算: 大阪' })
    // 精算 54,340 円(交通 28,340 + 日当 6,000 + 宿泊 20,000)、概算 55,000 円
    expect(screen.getByText('概算より 660 円 少ない')).toBeTruthy()
    fireEvent.click(link)
    expect(await screen.findByRole('link', { name: '大阪' })).toBeTruthy()
    expect(screen.getAllByText(/出張旅費等の特例/).length).toBeGreaterThan(0)
  })

  it('ほかの会社の出張は、URL を直接開いても見えない', async () => {
    renderApp()
    fireEvent.change(await screen.findByLabelText('会社'), { target: { value: 'c-sample' } })
    go('#/trips/t-m-001')
    expect(await screen.findByText(/出張申請が見つかりません/)).toBeTruthy()
  })

  it('旅費規程を変えると、出張の概算に効く(管理者)', async () => {
    const repo = renderApp()
    go('#/settings')
    fireEvent.change(await screen.findByLabelText('一般の日当'), { target: { value: '2,500' } })
    fireEvent.click(screen.getByRole('button', { name: '保存する' }))
    expect(await screen.findByText(/設定を保存しました/)).toBeTruthy()
    expect((await saved(repo)).companies[0].settings.travel.grades.find((g) => g.id === 'general')!.dailyAllowance).toBe(2_500)
    await actAs('e-m-sales-1')
    go('#/trips/new')
    fireEvent.change(await screen.findByLabelText('出発日'), { target: { value: '2026-12-01' } })
    fireEvent.change(screen.getByLabelText('帰着日'), { target: { value: '2026-12-02' } })
    expect(await screen.findByText('5,000 円')).toBeTruthy() // 日当 2,500 × 2 日
  })

  it('旅費規程の金額が正しくなければ保存しない', async () => {
    renderApp()
    go('#/settings')
    fireEvent.change(await screen.findByLabelText('一般の宿泊費'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: '保存する' }))
    expect(await screen.findByText('一般の宿泊費は 0〜100 万円の整数で入れてください')).toBeTruthy()
  })
})
