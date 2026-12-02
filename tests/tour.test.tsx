// ============================================================
// ガイドツアー: 手順が初期データと合っている・最初から最後までたどれて、各手順の部品が目立つ
// ============================================================
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from '@/App'
import { AppStateProvider } from '@/app/AppState'
import { TOUR_STEPS } from '@/app/tour-steps'
import { createMemoryRepository } from '@/data/repository'
import { seedData } from '@/data/seed'

afterEach(() => { cleanup(); localStorage.clear(); window.location.hash = '' })

describe('ツアーの手順', () => {
  const data = seedData()
  it('操作する人はその会社の社員。開く申請・出張は初期データにある', () => {
    for (const s of TOUR_STEPS) {
      expect(data.companies.some((c) => c.id === s.companyId), s.title).toBe(true)
      if (s.employeeId) expect(data.employees.find((e) => e.id === s.employeeId)?.companyId, s.title).toBe(s.companyId)
      const m = s.path.match(/^\/(expenses|trips)\/([^/]+)$/)
      if (m && m[2] !== 'new') {
        const list = m[1] === 'expenses' ? data.expenses : data.trips
        expect(list.find((x) => x.id === m[2])?.companyId, s.title).toBe(s.companyId)
      }
    }
  })
})

describe('ツアーの画面', () => {
  it('ホームから始め、次へで会社・操作する人・画面が切り替わり、各手順の部品が目立つ。最後に終わる', async () => {
    render(<AppStateProvider repo={createMemoryRepository()}><App /></AppStateProvider>)
    fireEvent.click(await screen.findByRole('button', { name: 'ガイドツアーを始める' }))
    for (const [i, s] of TOUR_STEPS.entries()) {
      const dialog = await screen.findByRole('dialog', { name: 'ガイドツアー' })
      expect(within(dialog).getByText(`ガイドツアー ${i + 1} / ${TOUR_STEPS.length}`)).toBeTruthy()
      expect(within(dialog).getByRole('heading', { name: s.title })).toBeTruthy()
      await waitFor(() => expect((screen.getByLabelText('会社') as HTMLSelectElement).value).toBe(s.companyId))
      if (s.employeeId) await waitFor(() => expect((screen.getByLabelText('操作する人') as HTMLSelectElement).value).toBe(s.employeeId))
      expect(window.location.hash).toBe(`#${s.path}`)
      await waitFor(() => expect(document.querySelector(`[data-tour="${s.target}"]`)?.classList.contains('tour-highlight'), s.title).toBe(true))
      fireEvent.click(within(dialog).getByRole('button', { name: i < TOUR_STEPS.length - 1 ? '次へ' : 'おわり' }))
    }
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'ガイドツアー' })).toBeNull())
    expect(document.querySelector('.tour-highlight')).toBeNull()
  })

  it('戻る・終えるができる。ヘッダーからも始められる', async () => {
    render(<AppStateProvider repo={createMemoryRepository()}><App /></AppStateProvider>)
    fireEvent.click(await screen.findByRole('button', { name: 'ガイドツアー' }))
    const dialog = await screen.findByRole('dialog', { name: 'ガイドツアー' })
    fireEvent.click(within(dialog).getByRole('button', { name: '次へ' }))
    expect(await within(dialog).findByRole('heading', { name: TOUR_STEPS[1].title })).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: '戻る' }))
    expect(await within(dialog).findByRole('heading', { name: TOUR_STEPS[0].title })).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'ツアーを終える' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'ガイドツアー' })).toBeNull())
  })
})
