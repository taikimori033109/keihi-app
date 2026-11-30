// ============================================================
// 画面の枠: 読み込み・会社と操作する人の切り替え・初期データに戻す
// ============================================================
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import App from '@/App'
import { AppStateProvider } from '@/app/AppState'
import { createMemoryRepository } from '@/data/repository'
import { seedData } from '@/data/seed'

afterEach(() => { cleanup(); localStorage.clear(); window.location.hash = '' })

const renderApp = (repo = createMemoryRepository()) => {
  render(<AppStateProvider repo={repo}><App /></AppStateProvider>)
  return repo
}

describe('アプリの枠', () => {
  it('初回は初期データで始まり、保存先に書く。最初の会社の最初の社員として操作する', async () => {
    const repo = renderApp()
    expect(await screen.findByRole('heading', { name: '株式会社ミホン商事' })).toBeTruthy()
    expect(screen.getByText(/見本 一郎\(代表取締役\)として操作しています/)).toBeTruthy()
    expect(await repo.load()).toEqual(seedData())
  })

  it('会社を切り替えると、その会社の社員だけが選べる', async () => {
    renderApp()
    const company = await screen.findByLabelText('会社')
    fireEvent.change(company, { target: { value: 'c-sample' } })
    expect(await screen.findByRole('heading', { name: '合同会社サンプル工房' })).toBeTruthy()
    const options = [...(screen.getByLabelText('操作する人') as HTMLSelectElement).options].map((o) => o.textContent)
    expect(options).toEqual(['模擬 四郎(申請者・上長・経理・管理者)', '仮置 五月(申請者)'])
  })

  it('操作する人を切り替えると、表示が変わり、再読み込みしても覚えている', async () => {
    const repo = renderApp()
    fireEvent.change(await screen.findByLabelText('操作する人'), { target: { value: 'e-m-acc' } })
    expect(await screen.findByText(/例示 三郎\(経理担当\)として操作しています。役割: 申請者・経理/)).toBeTruthy()
    cleanup()
    renderApp(repo)
    expect(await screen.findByText(/例示 三郎\(経理担当\)として操作しています/)).toBeTruthy()
  })

  it('保存されていたデータが壊れていても、初期データで始めて知らせる', async () => {
    renderApp(createMemoryRepository({ version: 99 }))
    expect(await screen.findByText('保存されていたデータを読めなかったため、初期データで始めました')).toBeTruthy()
    expect(screen.getByRole('heading', { name: '株式会社ミホン商事' })).toBeTruthy()
  })

  it('データの画面: 初期データに戻すと、変えたデータが元に戻る', async () => {
    const changed = seedData()
    changed.companies[0].name = '変更した会社'
    const repo = renderApp(createMemoryRepository(changed))
    expect(await screen.findByRole('heading', { name: '変更した会社' })).toBeTruthy()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('link', { name: 'データ' }))
    fireEvent.click(await screen.findByRole('button', { name: '初期データに戻す' }))
    expect(await screen.findByText('初期データに戻しました')).toBeTruthy()
    await waitFor(async () => expect(await repo.load()).toEqual(seedData()))
  })
})
