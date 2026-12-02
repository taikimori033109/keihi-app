// ============================================================
// 仕訳の画面: 期間で絞る・ソフトごとの書き方・書き出しと印・勘定科目の設定が効く・経理だけ
// ============================================================
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from '@/App'
import { AppStateProvider } from '@/app/AppState'
import { createMemoryRepository } from '@/data/repository'
import type { AppData } from '@/data/schema'

let blobs: Blob[] = []
beforeEach(() => {
  blobs = []
  // jsdom にはファイルの保存が無いので、書き出した中身を受け取る
  URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return 'blob:test' })
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})
afterEach(() => { cleanup(); localStorage.clear(); window.location.hash = ''; vi.restoreAllMocks() })

const renderApp = (repo = createMemoryRepository()) => {
  render(<AppStateProvider repo={repo}><App /></AppStateProvider>)
  return repo
}
const actAs = async (employeeId: string) => fireEvent.change(await screen.findByLabelText('操作する人'), { target: { value: employeeId } })
const saved = async (repo: ReturnType<typeof createMemoryRepository>) => (await repo.load()) as AppData
const november = async () => {
  fireEvent.change(await screen.findByLabelText('期間(支払った日)の始め'), { target: { value: '2026-11-01' } })
  fireEvent.change(screen.getByLabelText('終わり'), { target: { value: '2026-11-30' } })
}

describe('仕訳の画面', () => {
  it('11 月の承認済みの申請(3 行)を見せ、書き出すと印がつき、次からは除かれる', async () => {
    const repo = renderApp()
    await actAs('e-m-acc')
    fireEvent.click(screen.getByRole('link', { name: '仕訳' }))
    await november()
    // 承認済み: x-m-005(書籍 5,500)・x-m-008(電車 2,340・会食 12,100)
    expect(await screen.findByRole('heading', { name: '仕訳(3 行・2 件の申請・合計 19,940 円)' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'CSV を書き出す' }))
    expect(await screen.findByText('3 行の仕訳を書き出しました。2 件の申請に書き出し済みの印をつけました')).toBeTruthy()
    const bytes = new Uint8Array(await blobs[0].arrayBuffer())
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]) // BOM つきの UTF-8
    const csv = new TextDecoder('utf-8').decode(bytes.slice(3))
    expect(csv.split('\r\n')[0]).toBe('計上日,借方勘定科目,借方科目コード,貸方勘定科目,貸方補助科目,金額,税率,消費税額,控除の根拠,控除の割合(%),控除できる税額,登録番号,摘要')
    expect(csv).toContain('2026/11/12,接待交際費,7120,未払金,仮名 次郎,12100,10%,1100,transitional,70,770,,客先訪問の交通費と会食 / 居酒屋サンプル / 客先との会食(3 名)')
    const data = await saved(repo)
    expect(data.expenses.filter((x) => x.journalExportedAt).map((x) => x.id).sort()).toEqual(['x-m-005', 'x-m-008'])
    expect(await screen.findByText('この期間に、書き出す承認済みの申請はありません')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('書き出し済みも含める'))
    expect(await screen.findByRole('heading', { name: /仕訳\(3 行/ })).toBeTruthy()
  })

  it('ソフトを選ぶと、税区分の書き方が変わる(弥生は Shift_JIS)', async () => {
    renderApp()
    await actAs('e-m-acc')
    fireEvent.click(screen.getByRole('link', { name: '仕訳' }))
    await november()
    fireEvent.change(screen.getByLabelText('会計ソフト'), { target: { value: 'yayoi' } })
    expect(await screen.findByText('課対仕入内10%区分70%')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('書き出した申請に印をつける'))
    fireEvent.click(screen.getByRole('button', { name: 'CSV を書き出す' }))
    expect(await screen.findByText('3 行の仕訳を書き出しました')).toBeTruthy()
    const text = new TextDecoder('shift_jis').decode(new Uint8Array(await blobs[0].arrayBuffer()))
    expect(text.split('\r\n')[0].startsWith('2000,,,2026/11/05,新聞図書費')).toBe(true)
  })

  it('勘定科目の設定を変えると、仕訳に効く', async () => {
    renderApp()
    window.location.hash = '#/settings' // 社長(管理者)
    fireEvent.change(await screen.findByLabelText('接待交際費の勘定科目'), { target: { value: 'misc' } })
    fireEvent.change(screen.getByLabelText('勘定科目 7 の名前'), { target: { value: '雑費(交際)' } })
    fireEvent.click(screen.getByRole('button', { name: '保存する' }))
    expect(await screen.findByText(/設定を保存しました/)).toBeTruthy()
    await actAs('e-m-acc')
    fireEvent.click(screen.getByRole('link', { name: '仕訳' }))
    await november()
    const table = (await screen.findByRole('heading', { name: /仕訳\(3 行/ })).closest('section')!
    expect(within(table).getByText('雑費(交際)')).toBeTruthy()
    expect(within(table).queryByText('接待交際費')).toBeNull()
  })

  it('勘定科目の名前が重複していれば保存しない', async () => {
    renderApp()
    window.location.hash = '#/settings'
    fireEvent.change(await screen.findByLabelText('勘定科目 1 の名前'), { target: { value: '会議費' } })
    fireEvent.click(screen.getByRole('button', { name: '保存する' }))
    expect(await screen.findByText('勘定科目「会議費」が重複しています')).toBeTruthy()
  })

  it('経理でない人には、メニューが出ず、URL を開いても書き出せない', async () => {
    renderApp()
    await actAs('e-m-sales-1')
    await waitFor(() => expect(screen.queryByRole('link', { name: '仕訳' })).toBeNull())
    window.location.hash = '#/journal'
    expect(await screen.findByText(/仕訳を書き出せるのは経理の担当だけです/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'CSV を書き出す' })).toBeNull()
  })
})
