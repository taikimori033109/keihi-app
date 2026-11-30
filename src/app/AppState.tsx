// ============================================================
// アプリ全体の状態(データ・いまの会社と社員)と、保存
//   データを変える操作は、ここの関数を通す(変えたら保存先へ書く)
// ============================================================
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { migrate, type AppData } from '@/data/schema'
import { companyView } from '@/data/scope'
import { seedData } from '@/data/seed'
import type { Repository } from '@/data/repository'
import { exportJson, importJson } from '@/data/transfer'
import { fixSession, loadSession, saveSession, type Session } from './session'

interface AppState {
  data: AppData
  session: Session
  view: ReturnType<typeof companyView>
  me: AppData['employees'][number]
  switchCompany(companyId: string): void
  switchEmployee(employeeId: string): void
  resetToSeed(): Promise<void>
  exportData(): string
  importData(text: string): Promise<void>
}

const Ctx = createContext<AppState | null>(null)

export function useApp(): AppState {
  const v = useContext(Ctx)
  if (!v) throw new Error('AppStateProvider の外で useApp を使っています')
  return v
}

type Loaded = { data: AppData; session: Session; notice: string | null }

async function loadInitial(repo: Repository): Promise<Loaded> {
  let notice: string | null = null
  let data: AppData
  try {
    const raw = await repo.load()
    data = raw === null ? seedData() : migrate(raw)
    if (raw === null) await repo.save(data)
  } catch {
    // 保存先が読めない・形が壊れているときは、初期データで始める(画面を止めない)
    data = seedData()
    notice = '保存されていたデータを読めなかったため、初期データで始めました'
  }
  const session = fixSession(data, loadSession())
  if (!session) throw new Error('会社・社員がありません')
  return { data, session, notice }
}

export function AppStateProvider({ repo, children }: { repo: Repository; children: ReactNode }) {
  const [state, setState] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    loadInitial(repo).then((s) => { if (alive) setState(s) }, (e: unknown) => { if (alive) setError(e instanceof Error ? e.message : '読み込みに失敗しました') })
    return () => { alive = false }
  }, [repo])

  const setSession = useCallback((next: Session) => {
    saveSession(next)
    setState((s) => (s ? { ...s, session: next } : s))
  }, [])

  const replaceData = useCallback(async (data: AppData) => {
    await repo.save(data)
    setState((s) => {
      const session = fixSession(data, s?.session ?? null)
      if (!session) return s
      saveSession(session)
      return { data, session, notice: null }
    })
  }, [repo])

  const value = useMemo<AppState | null>(() => {
    if (!state) return null
    const { data, session } = state
    const view = companyView(data, session.companyId)
    const me = view.employees.find((e) => e.id === session.employeeId) ?? view.employees[0]
    return {
      data, session, view, me,
      switchCompany: (companyId) => { const s = fixSession(data, { companyId, employeeId: '' }); if (s) setSession(s) },
      switchEmployee: (employeeId) => setSession({ companyId: session.companyId, employeeId }),
      resetToSeed: () => replaceData(seedData()),
      exportData: () => exportJson(data),
      importData: (text) => replaceData(importJson(text)),
    }
  }, [state, setSession, replaceData])

  if (error) return <p className="p-6 text-red-700">{error}</p>
  if (!value) return <p className="p-6 text-slate-500">読み込み中…</p>
  return (
    <Ctx.Provider value={value}>
      {state?.notice && <p role="status" className="bg-amber-50 px-4 py-2 text-sm text-amber-900">{state.notice}</p>}
      {children}
    </Ctx.Provider>
  )
}
