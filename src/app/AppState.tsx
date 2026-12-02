// ============================================================
// アプリ全体の状態(データ・いまの会社と社員)と、保存
//   データを変える操作は、ここの関数を通す(変えたら保存先へ書く)
//   業務の判断(誰が承認できるか・経路・入力の確認)は src/domain/ の関数に任せ、ここは保存と状態の更新だけをする
// ============================================================
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { migrate, type AppData, type StoredFile } from '@/data/schema'
import { companyView, type CompanyView } from '@/data/scope'
import { seedData, seedFiles } from '@/data/seed'
import type { Repository } from '@/data/repository'
import { exportJson, importJson } from '@/data/transfer'
import { approve, FlowError, isEditable, returnToApplicant, submit, withdraw } from '@/domain/approval'
import { categoryOf, expenseReceiptIds, type Expense, type ExpenseInput } from '@/domain/expense'
import { diffExpense, revisionFileIds, wasEverSubmitted } from '@/domain/ebook'
import { canStartSettlement, settlementAutoLines, submitTrip, type Trip, type TripInput } from '@/domain/travel'
import { autoMatch, foreignCardLines, matchableLines, newRowsOnly, parseCardCsv, type CardMatch, type CardTransaction } from '@/domain/card'
import type { CompanySettings, Employee } from '@/domain/types'
import { canEditSettings, validateSettings } from '@/domain/settings'
import { fixSession, loadSession, saveSession, type Session } from './session'

interface AppState {
  data: AppData
  session: Session
  view: CompanyView
  me: Employee
  switchCompany(companyId: string): void
  switchEmployee(employeeId: string): void
  /** 会社と操作する人を一度に切り替える(ガイドツアー)。その会社にいない人なら、その会社の最初の人 */
  switchTo(companyId: string, employeeId: string): void
  resetToSeed(): Promise<void>
  exportData(): Promise<string>
  importData(text: string): Promise<void>
  /** 下書きを保存する(id が null なら新しく作る)。保存した申請の ID を返す */
  saveDraft(id: string | null, input: ExpenseInput): Promise<string>
  deleteDraft(id: string): Promise<void>
  submitExpense(id: string): Promise<void>
  approveExpense(id: string, comment: string): Promise<void>
  returnExpense(id: string, comment: string): Promise<void>
  withdrawExpense(id: string): Promise<void>
  /** 新しい明細の ID */
  newLineId(): string
  /** 添付ファイルを保存し、ID を返す(申請にはまだ付けない。下書きの保存で付く) */
  addFile(file: Omit<StoredFile, 'id' | 'companyId' | 'addedAt'>): Promise<string>
  getFiles(ids: readonly string[]): Promise<StoredFile[]>
  /** 会社の設定を変える(管理者だけ) */
  updateSettings(settings: CompanySettings): Promise<void>
  /** 出張申請の下書きを保存する(id が null なら新しく作る)。ID を返す */
  saveTripDraft(id: string | null, input: TripInput): Promise<string>
  deleteTripDraft(id: string): Promise<void>
  submitTrip(id: string): Promise<void>
  approveTrip(id: string, comment: string): Promise<void>
  returnTrip(id: string, comment: string): Promise<void>
  withdrawTrip(id: string): Promise<void>
  /** 承認済みの出張の精算(日当・宿泊費の明細が入った立替経費の下書き)を作り、その ID を返す */
  startSettlement(tripId: string): Promise<string>
  /** カード会社の明細(CSV の文字列)を取り込む(経理だけ)。足した件数・取り込み済みで飛ばした件数・読めなかった行 */
  importCardStatement(cardId: string, csv: string): Promise<{ added: number; duplicates: number; errors: { line: number; message: string }[] }>
  /** 自動の突合(経理だけ)。結んだ件数を返す */
  autoMatchCard(cardId: string): Promise<number>
  /** 手で突合する・外す(経理だけ) */
  matchCardTransaction(transactionId: string, match: CardMatch): Promise<void>
  unmatchCardTransaction(transactionId: string): Promise<void>
  /** 自分のカードの未申請の明細から、立替経費の下書きを作る(明細と結んだ状態で)。その ID を返す */
  createExpenseFromCard(transactionIds: readonly string[]): Promise<string>
  /** 仕訳を書き出した申請に印をつける(経理だけ・承認済みだけ) */
  markJournalExported(expenseIds: readonly string[]): Promise<void>
}

const Ctx = createContext<AppState | null>(null)

export function useApp(): AppState {
  const v = useContext(Ctx)
  if (!v) throw new Error('AppStateProvider の外で useApp を使っています')
  return v
}

type Loaded = { data: AppData; session: Session; notice: string | null }

/** どの申請からも使われていないファイルを消す(添付したあと保存せずに離れたときなど) */
async function removeUnusedFiles(repo: Repository, data: AppData): Promise<void> {
  // 訂正の履歴に残っている(外した)領収書も、消さずに残す
  const used = new Set(data.expenses.flatMap((x) => [...expenseReceiptIds(x), ...revisionFileIds(x)]))
  const unused = (await repo.allFiles()).filter((f) => !used.has(f.id)).map((f) => f.id)
  if (unused.length > 0) await repo.deleteFiles(unused)
}

async function loadInitial(repo: Repository): Promise<Loaded> {
  let notice: string | null = null
  let data: AppData
  try {
    const raw = await repo.load()
    data = raw === null ? seedData() : migrate(raw)
    if (raw === null) await repo.replaceFiles(seedFiles())
    // 版を変換したときも、今の版で保存し直す
    if (raw === null || (raw as { version?: unknown }).version !== data.version) await repo.save(data)
    await removeUnusedFiles(repo, data)
  } catch {
    // 保存先が読めない・形が壊れているときは、初期データで始める(画面を止めない)
    data = seedData()
    notice = '保存されていたデータを読めなかったため、初期データで始めました'
  }
  const session = fixSession(data, loadSession())
  if (!session) throw new Error('会社・社員がありません')
  return { data, session, notice }
}

const newId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`

export function AppStateProvider({ repo, children }: { repo: Repository; children: ReactNode }) {
  const [state, setState] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  // 続けて操作したときに、前の操作の結果の上に重ねるため、最新の値を持っておく(変えるときは commit を通す)
  const latest = useRef<Loaded | null>(null)
  const commit = useCallback((next: Loaded) => {
    latest.current = next
    setState(next)
  }, [])

  useEffect(() => {
    let alive = true
    loadInitial(repo).then((s) => { if (alive) commit(s) }, (e: unknown) => { if (alive) setError(e instanceof Error ? e.message : '読み込みに失敗しました') })
    return () => { alive = false }
  }, [repo, commit])

  const setSession = useCallback((next: Session) => {
    saveSession(next)
    if (latest.current) commit({ ...latest.current, session: next })
  }, [commit])

  const replaceData = useCallback(async (data: AppData, files: readonly StoredFile[]) => {
    await repo.save(data)
    await repo.replaceFiles(files)
    const session = fixSession(data, latest.current?.session ?? null)
    if (!session) return
    saveSession(session)
    commit({ data, session, notice: null })
  }, [repo, commit])

  /** 申請 1 件(立替経費・出張申請)を変えて保存する。変える関数が FlowError を投げたら、何も保存しない */
  const updateItem = useCallback(async <K extends 'expenses' | 'trips'>(
    kind: K, id: string, change: (x: AppData[K][number], ctx: { me: Employee; view: CompanyView; now: Date }) => AppData[K][number],
  ) => {
    const cur = latest.current
    if (!cur) return
    const view = companyView(cur.data, cur.session.companyId)
    const me = view.employees.find((e) => e.id === cur.session.employeeId)
    const target = (view[kind] as AppData[K][number][]).find((x) => x.id === id)
    if (!me || !target) throw new FlowError('申請が見つかりません')
    const changed = change(target, { me, view, now: new Date() })
    const data = { ...cur.data, [kind]: (cur.data[kind] as AppData[K][number][]).map((x) => (x.id === id ? changed : x)) }
    await repo.save(data)
    commit({ ...cur, data })
  }, [repo, commit])
  const updateExpense = useCallback(
    (id: string, change: (x: Expense, ctx: { me: Employee; view: CompanyView; now: Date }) => Expense) => updateItem('expenses', id, change),
    [updateItem],
  )
  const updateTrip = useCallback(
    (id: string, change: (x: Trip, ctx: { me: Employee; view: CompanyView; now: Date }) => Trip) => updateItem('trips', id, change),
    [updateItem],
  )

  /** 業務データを変えて保存する(変える関数が FlowError を投げたら、何も保存しない) */
  const mutateData = useCallback(async (change: (data: AppData, ctx: { me: Employee; view: CompanyView }) => AppData) => {
    const cur = latest.current
    if (!cur) throw new FlowError('読み込み中です')
    const view = companyView(cur.data, cur.session.companyId)
    const me = view.employees.find((e) => e.id === cur.session.employeeId)
    if (!me) throw new FlowError('操作する人が見つかりません')
    const data = change(cur.data, { me, view })
    await repo.save(data)
    commit({ ...cur, data })
  }, [repo, commit])

  const value = useMemo<AppState | null>(() => {
    if (!state) return null
    const { data, session } = state
    const view = companyView(data, session.companyId)
    const me = view.employees.find((e) => e.id === session.employeeId) ?? view.employees[0]
    const settings = () => {
      const s = latest.current && companyView(latest.current.data, latest.current.session.companyId).company?.settings
      if (!s) throw new FlowError('会社が見つかりません')
      return s
    }
    return {
      data, session, view, me,
      switchCompany: (companyId) => { const s = fixSession(data, { companyId, employeeId: '' }); if (s) setSession(s) },
      switchEmployee: (employeeId) => setSession({ companyId: session.companyId, employeeId }),
      switchTo: (companyId, employeeId) => { const s = fixSession(latest.current?.data ?? data, { companyId, employeeId }); if (s) setSession(s) },
      resetToSeed: () => replaceData(seedData(), seedFiles()),
      exportData: async () => exportJson(data, await repo.allFiles()),
      importData: async (text) => { const r = importJson(text); await replaceData(r.data, r.files) },

      saveDraft: async (id, input) => {
        const cur = latest.current
        if (!cur) throw new FlowError('読み込み中です')
        const now = new Date().toISOString()
        if (id === null) {
          const created: Expense = {
            id: newId('x'), companyId: session.companyId, applicantId: me.id, title: input.title,
            lines: input.lines.filter((l) => !categoryOf(l.category).isTravelAllowance), tripId: null, journalExportedAt: null, revisions: [],
            status: 'draft', route: [], currentStep: 0, history: [], createdAt: now, updatedAt: now,
          }
          const nextData = { ...cur.data, expenses: [...cur.data.expenses, created] }
          await repo.save(nextData)
          commit({ ...cur, data: nextData })
          return created.id
        }
        let removed: string[] = []
        await updateExpense(id, (x, { me: actor }) => {
          if (x.applicantId !== actor.id) throw new FlowError('直せるのは申請者本人だけです')
          if (!isEditable(x)) throw new FlowError('下書き・差し戻しの申請だけ直せます')
          // 日当・宿泊費の明細は旅費規程で決まるので、画面から来た値ではなく保存済みのものを残す
          const lines = [...x.lines.filter((l) => categoryOf(l.category).isTravelAllowance), ...input.lines.filter((l) => !categoryOf(l.category).isTravelAllowance)]
          // 一度申請した申請の訂正は、履歴に残し、外した領収書の画像も消さない(電子帳簿保存法)
          if (wasEverSubmitted(x)) {
            const changes = diffExpense(x, { title: input.title, lines })
            const revisions = changes.length > 0 ? [...x.revisions, { at: now, actorId: actor.id, changes }] : x.revisions
            return { ...x, title: input.title, lines, revisions, updatedAt: now }
          }
          const kept = new Set(expenseReceiptIds({ lines }))
          removed = expenseReceiptIds(x).filter((r) => !kept.has(r))
          return { ...x, title: input.title, lines, updatedAt: now }
        })
        if (removed.length > 0) await repo.deleteFiles(removed)
        // 明細を消した・支払い方法を変えたら、その明細と結んでいたカードの明細を外す
        await mutateData((d) => {
          const x = d.expenses.find((e) => e.id === id)
          const stale = (t: CardTransaction) => t.match?.expenseId === id && !x?.lines.some((l) => l.id === t.match!.lineId && l.cardId === t.cardId)
          return d.cardTransactions.some(stale) ? { ...d, cardTransactions: d.cardTransactions.map((t) => (stale(t) ? { ...t, match: null } : t)) } : d
        })
        return id
      },
      deleteDraft: async (id) => {
        const cur = latest.current
        if (!cur) return
        const target = companyView(cur.data, cur.session.companyId).expenses.find((x) => x.id === id)
        if (!target || target.applicantId !== cur.session.employeeId || target.status !== 'draft') throw new FlowError('消せるのは自分の下書きだけです')
        if (wasEverSubmitted(target)) throw new FlowError('一度申請した申請は消せません(電子帳簿保存法のため、記録として残します)')
        const nextData = {
          ...cur.data,
          expenses: cur.data.expenses.filter((x) => x.id !== id),
          // この申請と結んでいたカードの明細は、未申請に戻す
          cardTransactions: cur.data.cardTransactions.map((t) => (t.match?.expenseId === id ? { ...t, match: null } : t)),
        }
        await repo.save(nextData)
        await repo.deleteFiles(expenseReceiptIds(target))
        commit({ ...cur, data: nextData })
      },
      submitExpense: (id) => updateExpense(id, (x, c) => {
        const bad = foreignCardLines(x, c.view.cards)
        if (bad.length > 0) throw new FlowError(`明細 ${bad[0] + 1}: このカードは申請者のカードではありません`)
        return submit(x, c.me, c.view.employees, settings(), c.now)
      }),
      approveExpense: (id, comment) => updateExpense(id, (x, c) => approve(x, c.me, c.view.employees, c.now, comment)),
      returnExpense: (id, comment) => updateExpense(id, (x, c) => returnToApplicant(x, c.me, c.view.employees, c.now, comment)),
      withdrawExpense: (id) => updateExpense(id, (x, c) => withdraw(x, c.me, c.now)),
      newLineId: () => newId('l'),
      addFile: async (file) => {
        const id = newId('f')
        await repo.putFile({ ...file, id, companyId: session.companyId, addedAt: new Date().toISOString() })
        return id
      },
      getFiles: async (ids) => (await repo.getFiles(ids)).filter((f) => f.companyId === session.companyId),
      saveTripDraft: async (id, input) => {
        const cur = latest.current
        if (!cur) throw new FlowError('読み込み中です')
        const now = new Date().toISOString()
        if (id === null) {
          const created: Trip = {
            id: newId('t'), companyId: session.companyId, applicantId: me.id, ...input,
            status: 'draft', route: [], currentStep: 0, history: [], createdAt: now, updatedAt: now,
          }
          const nextData = { ...cur.data, trips: [...cur.data.trips, created] }
          await repo.save(nextData)
          commit({ ...cur, data: nextData })
          return created.id
        }
        await updateTrip(id, (t, { me: actor }) => {
          if (t.applicantId !== actor.id) throw new FlowError('直せるのは申請者本人だけです')
          if (!isEditable(t)) throw new FlowError('下書き・差し戻しの申請だけ直せます')
          return { ...t, ...input, updatedAt: now }
        })
        return id
      },
      deleteTripDraft: async (id) => {
        const cur = latest.current
        if (!cur) return
        const target = companyView(cur.data, cur.session.companyId).trips.find((t) => t.id === id)
        if (!target || target.applicantId !== cur.session.employeeId || target.status !== 'draft') throw new FlowError('消せるのは自分の下書きだけです')
        const nextData = { ...cur.data, trips: cur.data.trips.filter((t) => t.id !== id) }
        await repo.save(nextData)
        commit({ ...cur, data: nextData })
      },
      submitTrip: (id) => updateTrip(id, (t, c) => submitTrip(t, c.me, c.view.employees, settings(), c.now)),
      approveTrip: (id, comment) => updateTrip(id, (t, c) => approve(t, c.me, c.view.employees, c.now, comment)),
      returnTrip: (id, comment) => updateTrip(id, (t, c) => returnToApplicant(t, c.me, c.view.employees, c.now, comment)),
      withdrawTrip: (id) => updateTrip(id, (t, c) => withdraw(t, c.me, c.now)),
      startSettlement: async (tripId) => {
        const cur = latest.current
        if (!cur) throw new FlowError('読み込み中です')
        const view = companyView(cur.data, cur.session.companyId)
        const actor = view.employees.find((e) => e.id === cur.session.employeeId)
        const trip = view.trips.find((t) => t.id === tripId)
        if (!actor || !trip || !view.company) throw new FlowError('出張申請が見つかりません')
        if (!canStartSettlement(trip, actor, view.expenses)) throw new FlowError('精算できるのは、承認済みで、まだ精算していない自分の出張だけです')
        const now = new Date().toISOString()
        const created: Expense = {
          id: newId('x'), companyId: trip.companyId, applicantId: actor.id, title: `出張精算: ${trip.destination}`,
          lines: settlementAutoLines(trip, view.company.settings.travel, actor.travelGradeId, () => newId('l')), tripId: trip.id, journalExportedAt: null, revisions: [],
          status: 'draft', route: [], currentStep: 0, history: [], createdAt: now, updatedAt: now,
        }
        const nextData = { ...cur.data, expenses: [...cur.data.expenses, created] }
        await repo.save(nextData)
        commit({ ...cur, data: nextData })
        return created.id
      },
      importCardStatement: async (cardId, csv) => {
        let result = { added: 0, duplicates: 0, errors: [] as { line: number; message: string }[] }
        await mutateData((d, { me: actor, view: v }) => {
          if (!actor.isAccounting) throw new FlowError('カードの明細を取り込めるのは経理の担当だけです')
          const card = v.cards.find((c) => c.id === cardId)
          if (!card) throw new FlowError('カードが見つかりません')
          const parsed = parseCardCsv(csv)
          if (parsed.rows.length === 0 && parsed.errors.length > 0 && parsed.errors[0].line === 1) throw new FlowError(parsed.errors[0].message)
          const fresh = newRowsOnly(cardId, parsed.rows, v.cardTransactions)
          const importedAt = new Date().toISOString()
          const added: CardTransaction[] = fresh.rows.map((r) => ({ id: newId('ct'), companyId: card.companyId, cardId, ...r, importedAt, match: null }))
          result = { added: added.length, duplicates: fresh.duplicates, errors: parsed.errors }
          return { ...d, cardTransactions: [...d.cardTransactions, ...added] }
        })
        return result
      },
      autoMatchCard: async (cardId) => {
        let count = 0
        await mutateData((d, { me: actor, view: v }) => {
          if (!actor.isAccounting) throw new FlowError('突合できるのは経理の担当だけです')
          const found = new Map(autoMatch(cardId, v.cardTransactions, v.expenses).map((m) => [m.transactionId, m.match]))
          count = found.size
          return found.size === 0 ? d : { ...d, cardTransactions: d.cardTransactions.map((t) => (found.has(t.id) ? { ...t, match: found.get(t.id)! } : t)) }
        })
        return count
      },
      matchCardTransaction: (transactionId, match) => mutateData((d, { me: actor, view: v }) => {
        if (!actor.isAccounting) throw new FlowError('突合できるのは経理の担当だけです')
        const t = v.cardTransactions.find((x) => x.id === transactionId)
        if (!t || t.match) throw new FlowError('このカードの明細は突合できません')
        const ok = matchableLines(t.cardId, v.expenses, v.cardTransactions).some((c) => c.expense.id === match.expenseId && c.line.id === match.lineId)
        if (!ok) throw new FlowError('この申請の明細とは突合できません(同じカードの、申請済みで、まだ結ばれていない明細だけ)')
        return { ...d, cardTransactions: d.cardTransactions.map((x) => (x.id === transactionId ? { ...x, match } : x)) }
      }),
      unmatchCardTransaction: (transactionId) => mutateData((d, { me: actor, view: v }) => {
        if (!actor.isAccounting) throw new FlowError('突合を外せるのは経理の担当だけです')
        if (!v.cardTransactions.some((x) => x.id === transactionId)) throw new FlowError('カードの明細が見つかりません')
        return { ...d, cardTransactions: d.cardTransactions.map((x) => (x.id === transactionId ? { ...x, match: null } : x)) }
      }),
      createExpenseFromCard: async (transactionIds) => {
        let createdId = ''
        await mutateData((d, { me: actor, view: v }) => {
          const txs = transactionIds.map((tid) => v.cardTransactions.find((t) => t.id === tid))
          if (txs.length === 0 || txs.some((t) => !t || t.match !== null)) throw new FlowError('未申請のカードの明細を選んでください')
          if (txs.some((t) => v.cards.find((c) => c.id === t!.cardId)?.holderId !== actor.id)) throw new FlowError('自分のカードの明細だけ申請できます')
          const now = new Date().toISOString()
          const sorted = [...(txs as CardTransaction[])].sort((a, b) => a.date.localeCompare(b.date))
          const lines = sorted.map((t) => ({
            id: newId('l'), date: t.date, category: 'other' as const, payee: t.merchant, memo: '', amount: t.amount,
            taxCategory: 'standard10' as const, invoiceNumber: null, receiptIds: [], cardId: t.cardId,
          }))
          const created: Expense = {
            id: newId('x'), companyId: actor.companyId, applicantId: actor.id, title: '', lines, tripId: null, journalExportedAt: null, revisions: [],
            status: 'draft', route: [], currentStep: 0, history: [], createdAt: now, updatedAt: now,
          }
          createdId = created.id
          const lineOf = new Map(sorted.map((t, i) => [t.id, lines[i].id]))
          return {
            ...d,
            expenses: [...d.expenses, created],
            cardTransactions: d.cardTransactions.map((t) => (lineOf.has(t.id) ? { ...t, match: { expenseId: created.id, lineId: lineOf.get(t.id)! } } : t)),
          }
        })
        return createdId
      },
      markJournalExported: (expenseIds) => mutateData((d, { me: actor, view: v }) => {
        if (!actor.isAccounting) throw new FlowError('仕訳を書き出せるのは経理の担当だけです')
        const ids = new Set(expenseIds)
        if (v.expenses.some((x) => ids.has(x.id) && x.status !== 'approved')) throw new FlowError('承認済みの申請だけ書き出せます')
        const at = new Date().toISOString()
        const mine = new Set(v.expenses.map((x) => x.id))
        return { ...d, expenses: d.expenses.map((x) => (ids.has(x.id) && mine.has(x.id) ? { ...x, journalExportedAt: at } : x)) }
      }),
      updateSettings: async (next) => {
        const cur = latest.current
        if (!cur) return
        const actor = cur.data.employees.find((e) => e.id === cur.session.employeeId)
        if (!actor || !canEditSettings(actor, cur.session.companyId)) throw new FlowError('会社の設定を変えられるのは管理者だけです')
        const errors = validateSettings(next)
        if (errors.length > 0) throw new FlowError(errors[0].message)
        const nextData = { ...cur.data, companies: cur.data.companies.map((c) => (c.id === cur.session.companyId ? { ...c, settings: { ...next } } : c)) }
        await repo.save(nextData)
        commit({ ...cur, data: nextData })
      },
    }
  }, [state, repo, setSession, replaceData, updateExpense, updateTrip, mutateData, commit])

  if (error) return <p className="p-6 text-rose-600">{error}</p>
  if (!value) return <p className="p-6 text-slate-500">読み込み中…</p>
  return (
    <Ctx.Provider value={value}>
      {state?.notice && <p role="status" className="bg-amber-50 px-4 py-2 text-sm text-amber-900">{state.notice}</p>}
      {children}
    </Ctx.Provider>
  )
}
