// ============================================================
// 会社の設定: 管理者だけが変えられる・変えた金額が承認経路に効く
// ============================================================
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from '@/App'
import { AppStateProvider } from '@/app/AppState'
import { createMemoryRepository } from '@/data/repository'
import type { AppData } from '@/data/schema'
import { validateSettings, canEditSettings } from '@/domain/settings'
import { seedData } from '@/data/seed'
import { DEFAULT_TRAVEL_POLICY } from '@/domain/travel'
import { DEFAULT_ACCOUNT_SETTINGS } from '@/domain/accounts'

afterEach(() => { cleanup(); localStorage.clear(); window.location.hash = '' })

describe('設定の確認(src/domain/settings.ts)', () => {
  it('金額は 1 円〜1,000 万円の整数', () => {
    const ok = { upperApprovalThreshold: 50_000, smallAmountSpecial: false, travel: DEFAULT_TRAVEL_POLICY, accounts: DEFAULT_ACCOUNT_SETTINGS }
    expect(validateSettings(ok)).toEqual([])
    for (const bad of [0, -1, 1.5, 10_000_001, Number.NaN]) expect(validateSettings({ ...ok, upperApprovalThreshold: bad }), String(bad)).toHaveLength(1)
  })
  it('変えられるのは、その会社の管理者だけ', () => {
    const emps = seedData().employees
    const ceo = emps.find((e) => e.id === 'e-m-ceo')!
    expect(canEditSettings(ceo, 'c-mihon')).toBe(true)
    expect(canEditSettings(ceo, 'c-sample')).toBe(false)
    expect(canEditSettings(emps.find((e) => e.id === 'e-m-acc')!, 'c-mihon')).toBe(false)
  })
})

describe('会社の設定の画面', () => {
  const renderApp = (repo = createMemoryRepository()) => {
    render(<AppStateProvider repo={repo}><App /></AppStateProvider>)
    return repo
  }

  it('管理者は金額を変えられ、その会社だけに保存される。新しい申請の経路に効く', async () => {
    const repo = renderApp()
    fireEvent.click(await screen.findByRole('link', { name: '会社の設定' })) // 最初は社長(管理者)
    fireEvent.change(await screen.findByLabelText('上長の上長の承認が要る金額(税込・以上)'), { target: { value: '１０,０００' } })
    fireEvent.click(screen.getByRole('button', { name: '保存する' }))
    expect(await screen.findByText(/設定を保存しました/)).toBeTruthy()
    const data = (await repo.load()) as AppData
    expect(data.companies.find((c) => c.id === 'c-mihon')!.settings.upperApprovalThreshold).toBe(10_000)
    expect(data.companies.find((c) => c.id === 'c-sample')!.settings.upperApprovalThreshold).toBe(30_000)
    // 部員が 1 万円の申請を入力すると、上長の上長が経路に入る
    fireEvent.change(screen.getByLabelText('操作する人'), { target: { value: 'e-m-sales-1' } })
    window.location.hash = '#/expenses/new'
    fireEvent.change(within(await screen.findByRole('group', { name: '明細 1' })).getByLabelText('金額(税込)'), { target: { value: '10000' } })
    expect(await screen.findByText('合計が 10,000 円以上なら、上長の上長の承認も要ります。')).toBeTruthy()
    expect(screen.getByRole('list', { name: '承認経路' }).textContent).toContain('上長の上長')
  })

  it('正しくない金額は保存しない', async () => {
    const repo = renderApp()
    window.location.hash = '#/settings'
    fireEvent.change(await screen.findByLabelText('上長の上長の承認が要る金額(税込・以上)'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: '保存する' }))
    expect(await screen.findByText(/1 円から 1,000 万円まで/)).toBeTruthy()
    await waitFor(async () => expect(((await repo.load()) as AppData).companies[0].settings.upperApprovalThreshold).toBe(50_000))
  })

  it('管理者でない人には、メニューが出ず、URL を開いても変えられない', async () => {
    renderApp()
    fireEvent.change(await screen.findByLabelText('操作する人'), { target: { value: 'e-m-acc' } })
    await waitFor(() => expect(screen.queryByRole('link', { name: '会社の設定' })).toBeNull())
    window.location.hash = '#/settings'
    expect(await screen.findByText(/管理者だけです/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: '保存する' })).toBeNull()
  })
})
