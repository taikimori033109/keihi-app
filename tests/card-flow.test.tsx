// ============================================================
// 法人カードの画面: 自動の突合・CSV の取り込み・手での突合と外す・カードの明細から申請・権限・内訳
// ============================================================
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from '@/App'
import { AppStateProvider } from '@/app/AppState'
import { createMemoryRepository } from '@/data/repository'
import { seedData } from '@/data/seed'
import type { AppData } from '@/data/schema'

afterEach(() => { cleanup(); localStorage.clear(); window.location.hash = ''; vi.restoreAllMocks() })

const renderApp = (repo = createMemoryRepository()) => {
  render(<AppStateProvider repo={repo}><App /></AppStateProvider>)
  return repo
}
const actAs = async (employeeId: string) => fireEvent.change(await screen.findByLabelText('操作する人'), { target: { value: employeeId } })
const go = (hash: string) => { window.location.hash = hash }
const saved = async (repo: ReturnType<typeof createMemoryRepository>) => (await repo.load()) as AppData
const txOf = async (repo: ReturnType<typeof createMemoryRepository>, id: string) => (await saved(repo)).cardTransactions.find((t) => t.id === id)!

describe('法人カード(経理)', () => {
  it('自動で突合すると、金額と日付の合う 2 件が申請の明細と結ばれる', async () => {
    const repo = renderApp()
    await actAs('e-m-acc')
    fireEvent.click(screen.getByRole('link', { name: '法人カード' }))
    fireEvent.click(await screen.findByRole('button', { name: '自動で突合' }))
    expect(await screen.findByText('2 件を突合しました')).toBeTruthy()
    await waitFor(async () => expect((await txOf(repo, 'ct-m-001')).match?.expenseId).toBe('x-m-002'))
    expect((await txOf(repo, 'ct-m-002')).match?.expenseId).toBe('x-m-001')
    expect((await txOf(repo, 'ct-m-003')).match).toBeNull() // レンタカーは申請が無い
  })

  it('CSV を取り込むと、取り込み済みの行は飛ばし、読めない行は理由を出す', async () => {
    const repo = renderApp()
    await actAs('e-m-acc')
    go('#/cards')
    const csv = 'ご利用日,ご利用店名,ご利用金額\r\n2026/11/20,ﾚｽﾄﾗﾝﾐﾎﾝﾃｲ,"68,200"\r\n2026/11/28,ﾀﾞﾐｰｺｰﾋｰ,550\r\n2026/11/29,ｶｸｳﾃﾂﾄﾞｳ,"1,340"\r\n2026/11/30,返品,-550\r\n'
    fireEvent.change(await screen.findByLabelText('カードの明細の CSV'), { target: { files: [new File([csv], 'meisai.csv', { type: 'text/csv' })] } })
    expect(await screen.findByText('2 件を取り込みました。取り込み済みの 1 件は飛ばしました。読めなかった行: 5 行目(返金・0 円の行は取り込みません)')).toBeTruthy()
    const txs = (await saved(repo)).cardTransactions.filter((t) => t.cardId === 'card-m-sales')
    expect(txs.map((t) => [t.date, t.merchant, t.amount])).toContainEqual(['2026-11-29', 'カクウテツドウ', 1_340])
    expect(txs).toHaveLength(5)
  })

  it('見出しの無い CSV は取り込まない', async () => {
    renderApp()
    await actAs('e-m-acc')
    go('#/cards')
    fireEvent.change(await screen.findByLabelText('カードの明細の CSV'), { target: { files: [new File(['a,b\n1,2'], 'x.csv')] } })
    expect(await screen.findByText(/見出しの行に「利用日」「利用先」「利用金額」が見つかりません/)).toBeTruthy()
  })

  it('手で突合し、金額が違えば知らせ、外すと未突合に戻る', async () => {
    const data = seedData()
    // 申請済みのカード払いの明細を 1 件足す(レンタカー 7,700 円に対して 7,000 円で申請してしまった)
    const x = data.expenses.find((e) => e.id === 'x-m-002')!
    x.lines.push({ ...x.lines[0], id: 'l-rent', date: '2026-11-26', payee: 'レンタカー', amount: 7_000, receiptIds: [] })
    const repo = renderApp(createMemoryRepository(data))
    await actAs('e-m-acc')
    go('#/cards')
    const row = await screen.findByRole('listitem', { name: 'カードの明細 カクウレンタカー' })
    fireEvent.change(within(row).getByLabelText('カクウレンタカー と結ぶ申請の明細'), { target: { value: 'x-m-002/l-rent' } })
    fireEvent.click(within(row).getByRole('button', { name: '結ぶ' }))
    expect(await screen.findByText('突合しました')).toBeTruthy()
    expect((await txOf(repo, 'ct-m-003')).match).toEqual({ expenseId: 'x-m-002', lineId: 'l-rent' })
    const matched = screen.getByRole('listitem', { name: 'カードの明細 カクウレンタカー' })
    expect(within(matched).getByText('金額が違います(7,000 円)')).toBeTruthy()
    fireEvent.click(within(matched).getByRole('button', { name: '外す' }))
    expect(await screen.findByText('突合を外しました')).toBeTruthy()
    expect((await txOf(repo, 'ct-m-003')).match).toBeNull()
  })

  it('別の会社のカードは出ない', async () => {
    renderApp()
    fireEvent.change(await screen.findByLabelText('会社'), { target: { value: 'c-sample' } })
    go('#/cards')
    const options = [...((await screen.findByLabelText('突合するカード')) as HTMLSelectElement).options].map((o) => o.textContent)
    expect(options).toEqual(['法人カード(…0003)'])
  })
})

describe('法人カード(カードを持つ人)', () => {
  it('未申請の明細から申請を作ると、カード払いの明細が入り、明細と結ばれる。申請もできる', async () => {
    const repo = renderApp()
    await actAs('e-m-sales-1')
    fireEvent.click(screen.getByRole('link', { name: '法人カード' }))
    fireEvent.click(await screen.findByLabelText('2026/11/26 カクウレンタカー 7,700 円'))
    fireEvent.click(screen.getByRole('button', { name: '選んだ明細で申請を作る' }))
    expect(await screen.findByText(/カードの明細から申請を作りました/)).toBeTruthy()
    const g = within(screen.getByRole('group', { name: '明細 1' }))
    expect((g.getByLabelText('支払い方法') as HTMLSelectElement).value).toBe('card-m-sales')
    expect((g.getByLabelText('支払先') as HTMLInputElement).value).toBe('カクウレンタカー')
    expect(screen.getByText('法人カード払い')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('目的(件名)'), { target: { value: '展示会の荷物の運搬' } })
    fireEvent.click(screen.getByRole('button', { name: '申請する' }))
    expect(await screen.findByText('申請しました')).toBeTruthy()
    const x = (await saved(repo)).expenses.find((e) => e.title === '展示会の荷物の運搬')!
    expect(x.lines[0]).toMatchObject({ cardId: 'card-m-sales', amount: 7_700, date: '2026-11-26' })
    expect((await txOf(repo, 'ct-m-003')).match).toEqual({ expenseId: x.id, lineId: x.lines[0].id })
    expect(screen.getByText('法人カード(営業)(…0001)')).toBeTruthy() // 詳細の支払い方法
  })

  it('明細から作った下書きを消すと、カードの明細は未申請に戻る', async () => {
    const repo = renderApp()
    await actAs('e-m-sales-1')
    go('#/cards')
    fireEvent.click(await screen.findByLabelText('2026/11/26 カクウレンタカー 7,700 円'))
    fireEvent.click(screen.getByRole('button', { name: '選んだ明細で申請を作る' }))
    await screen.findByText(/カードの明細から申請を作りました/)
    const id = (await txOf(repo, 'ct-m-003')).match!.expenseId
    go(`#/expenses/${id}`)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(await screen.findByRole('button', { name: '下書きを消す' }))
    await waitFor(async () => expect((await txOf(repo, 'ct-m-003')).match).toBeNull())
  })

  it('カードを持たず経理でもない人には、メニューが出ない。支払い方法は立替だけ', async () => {
    renderApp()
    await actAs('e-m-sales-2')
    await waitFor(() => expect(screen.queryByRole('link', { name: '法人カード' })).toBeNull())
    go('#/expenses/new')
    const pay = within(await screen.findByRole('group', { name: '明細 1' })).getByLabelText('支払い方法') as HTMLSelectElement
    expect([...pay.options].map((o) => o.textContent)).toEqual(['立替(自分で払った)'])
  })

  it('申請の詳細に、立替とカード払いの内訳が出る', async () => {
    renderApp()
    await actAs('e-m-sales-1')
    go('#/expenses/x-m-001')
    expect(await screen.findByText('法人カード払い')).toBeTruthy()
    expect(screen.getByText('1,800 円', { selector: 'dd' })).toBeTruthy()
    expect(screen.getByText('立替(本人に払う)').nextElementSibling?.textContent).toBe('1,340 円')
  })
})
