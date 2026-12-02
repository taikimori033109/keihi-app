// ============================================================
// 立替経費の入力(新しく作る・下書き / 差し戻しを直す)
//   件名(目的)と、領収書 1 枚ぶんずつの明細。明細は足したり外したりできる
//   入力しながら、合計・控除の見込み・承認経路(合計金額で決まる)を見せる。「下書き保存」と「申請する」
// ============================================================
import { useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useApp } from '@/app/AppState'
import { DeductionSummary, RouteView } from '@/components/ExpenseFacts'
import { ReceiptThumbs } from '@/components/Receipts'
import { fileToStored, useFiles } from '@/components/receipt-file'
import { todayYmd } from '@/components/format'
import { Button, Card, Notice } from '@/components/ui'
import { buildRoute, isEditable } from '@/domain/approval'
import {
  categoryOf, SELECTABLE_CATEGORIES, expenseDeduction, expenseTotal, MAX_LINES, validateExpenseInput,
  type ExpenseCategoryId, type ExpenseInput, type ExpenseLine, type InputError, type LineField,
} from '@/domain/expense'
import { deductionLabel, normalizeInvoiceNumber, TAX_CATEGORY_LABEL, type TaxCategory } from '@/domain/invoice'
import type { CompanySettings } from '@/domain/types'
import { cardLabel, type CorporateCard } from '@/domain/card'

/** 画面の明細の値(金額・登録番号は文字のまま持つ) */
interface LineValues extends Omit<ExpenseLine, 'amount' | 'invoiceNumber'> {
  amount: string
  invoiceNumber: string
}

const toLine = (v: LineValues): ExpenseLine => {
  const inv = normalizeInvoiceNumber(v.invoiceNumber)
  const amount = v.amount.normalize('NFKC').replace(/[,\s円]/g, '')
  return {
    ...v, payee: v.payee.trim(), memo: v.memo.trim(),
    amount: amount === '' ? 0 : Number(amount),
    invoiceNumber: inv === '' ? null : inv,
  }
}

const fromLine = (l: ExpenseLine): LineValues => ({ ...l, amount: String(l.amount), invoiceNumber: l.invoiceNumber ?? '' })

const blankLine = (id: string, date: string): LineValues => ({
  id, date, category: 'train', payee: '', memo: '', amount: '', taxCategory: categoryOf('train').defaultTax, invoiceNumber: '', receiptIds: [], cardId: null,
})

/** 入力欄の枠。名前の label は欄だけを包み、ヒントと誤りの文は外に出す(欄の名前に混ざらないように) */
function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="text-sm">
      <label className="block">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="mt-1 block">{children}</span>
      </label>
      {hint && !error && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  )
}

const inputCls = 'w-full rounded-md border border-slate-300 bg-white px-3 py-2'

function LineEditor({ index, value, errors, settings, cards, canRemove, onChange, onRemove, onAttach }: {
  index: number
  value: LineValues
  errors: readonly InputError[]
  settings: CompanySettings
  /** 申請者が持つ法人カード(支払い方法に出す) */
  cards: readonly CorporateCard[]
  canRemove: boolean
  onChange: (next: LineValues) => void
  onRemove: () => void
  onAttach: (files: FileList | null) => void
}) {
  const files = useFiles(value.receiptIds)
  const set = <K extends keyof LineValues>(k: K, v: LineValues[K]) => onChange({ ...value, [k]: v })
  const errorOf = (f: LineField) => errors.find((e) => e.line === index && e.field === f)?.message
  const line = toLine(value)
  const d = expenseDeduction({ lines: [line] }, settings).lines[0]
  return (
    <fieldset className="rounded-md border border-slate-200 p-4">
      <legend className="px-1 text-sm font-semibold text-slate-800">明細 {index + 1}</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="支払った日" error={errorOf('date')}>
          <input type="date" className={inputCls} value={value.date} max={todayYmd()} onChange={(e) => set('date', e.target.value)} />
        </Field>
        <Field label="種類">
          <select className={inputCls} value={value.category} onChange={(e) => {
            const c = e.target.value as ExpenseCategoryId
            onChange({ ...value, category: c, taxCategory: categoryOf(c).defaultTax })
          }}>
            {SELECTABLE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="支払先" error={errorOf('payee')}>
          <input className={inputCls} value={value.payee} onChange={(e) => set('payee', e.target.value)} placeholder="例: 架空鉄道" />
        </Field>
        <Field label="金額(税込)" error={errorOf('amount')}>
          <input className={inputCls} inputMode="numeric" value={value.amount} onChange={(e) => set('amount', e.target.value)} placeholder="例: 1340" />
        </Field>
        <div className="sm:col-span-2">
          <Field label="内容(区間・品名など)">
            <input className={inputCls} value={value.memo} onChange={(e) => set('memo', e.target.value)} placeholder="例: 東京〜横浜 往復" />
          </Field>
        </div>
        <Field label="支払い方法">
          <select className={inputCls} value={value.cardId ?? ''} onChange={(e) => set('cardId', e.target.value === '' ? null : e.target.value)}>
            <option value="">立替(自分で払った)</option>
            {cards.map((c) => <option key={c.id} value={c.id}>{cardLabel(c)}</option>)}
            {value.cardId && !cards.some((c) => c.id === value.cardId) && <option value={value.cardId}>(持っていないカード)</option>}
          </select>
        </Field>
        <Field label="税区分">
          <select className={inputCls} value={value.taxCategory} onChange={(e) => set('taxCategory', e.target.value as TaxCategory)}>
            {(Object.keys(TAX_CATEGORY_LABEL) as TaxCategory[]).map((t) => <option key={t} value={t}>{TAX_CATEGORY_LABEL[t]}</option>)}
          </select>
        </Field>
        <Field label="登録番号(適格請求書)" error={errorOf('invoiceNumber')} hint="領収書に「T」から始まる番号があれば入れます。無ければ空のまま">
          <input className={inputCls} value={value.invoiceNumber} onChange={(e) => set('invoiceNumber', e.target.value)} placeholder="T0000000000000" />
        </Field>
      </div>
      <p className="mt-3 text-xs text-slate-600">控除: {deductionLabel(d)}</p>
      <div className="mt-3 space-y-2">
        <ReceiptThumbs files={files} onRemove={(rid) => set('receiptIds', value.receiptIds.filter((r) => r !== rid))} />
        <input type="file" accept="image/*,application/pdf" multiple aria-label="領収書を付ける" onChange={(e) => { onAttach(e.target.files); e.target.value = '' }} className="text-sm" />
      </div>
      {canRemove && (
        <button type="button" onClick={onRemove} className="mt-3 text-sm text-red-700 hover:underline">明細 {index + 1} を外す</button>
      )}
    </fieldset>
  )
}

/** 旅費規程で決まる明細(日当・宿泊費)。直せないので、見せるだけ */
function AutoLineView({ index, line, settings }: { index: number; line: ExpenseLine; settings: CompanySettings }) {
  const d = expenseDeduction({ lines: [line] }, settings).lines[0]
  return (
    <section aria-label={`明細 ${index + 1}`} className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold text-slate-800">明細 {index + 1}: {categoryOf(line.category).label}</p>
        <p className="font-medium tabular-nums">{line.amount.toLocaleString('ja-JP')} 円</p>
      </div>
      <p className="mt-1 text-slate-600">{line.memo}(旅費規程で決まるので直せません)</p>
      <p className="mt-1 text-xs text-slate-600">控除: {deductionLabel(d)}</p>
    </section>
  )
}

export default function ExpenseFormPage() {
  const { id } = useParams()
  const location = useLocation()
  const flash = (location.state as { flash?: string } | null)?.flash
  const { view, me, saveDraft, submitExpense, addFile, newLineId } = useApp()
  const navigate = useNavigate()
  const existing = id ? view.expenses.find((x) => x.id === id) : undefined

  const [title, setTitle] = useState(existing?.title ?? '')
  const [lines, setLines] = useState<LineValues[]>(() => existing ? existing.lines.map(fromLine) : [blankLine(newLineId(), todayYmd())])
  const [errors, setErrors] = useState<InputError[]>([])
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (id && (!existing || existing.applicantId !== me.id || !isEditable(existing))) {
    return <Notice kind="error">この申請は直せません(見つからない・本人でない・承認待ちか承認済み)。<Link to="/expenses" className="underline">一覧へ</Link></Notice>
  }

  const input: ExpenseInput = { title: title.trim(), lines: lines.map(toLine) }
  const settings = view.company!.settings
  const trip = existing?.tripId ? view.trips.find((t) => t.id === existing.tripId) : undefined
  const myCards = view.cards.filter((c) => c.holderId === me.id)
  const total = expenseTotal(input)

  const save = async (andSubmit: boolean) => {
    setMessage(null)
    const errs = validateExpenseInput({ ...input, tripId: existing?.tripId ?? null }, todayYmd())
    // 下書きは、金額の形と登録番号の形だけ確かめる(途中でも保存できるように)
    const blocking = andSubmit ? errs : errs.filter((e) => e.field === 'invoiceNumber' || (e.field === 'amount' && input.lines[e.line ?? 0]?.amount !== 0))
    setErrors(blocking)
    if (blocking.length > 0) {
      const general = blocking.find((e) => e.line === null && e.field === 'lines')
      if (general) setMessage(general.message)
      return
    }
    setBusy(true)
    try {
      const savedId = await saveDraft(existing?.id ?? null, input)
      if (andSubmit) await submitExpense(savedId)
      navigate(`/expenses/${savedId}`, { state: { flash: andSubmit ? '申請しました' : '下書きを保存しました' } })
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '保存できませんでした')
      setBusy(false)
    }
  }

  const updateLine = (i: number, next: LineValues) => setLines((ls) => ls.map((l, n) => (n === i ? next : l)))
  const removeLine = (i: number) => {
    setLines((ls) => ls.filter((_, n) => n !== i))
    setErrors([]) // 明細の番号がずれるので、出していた誤りは消す(申請し直すとまた出る)
  }
  const addLine = () => setLines((ls) => [...ls, blankLine(newLineId(), ls.at(-1)?.date ?? todayYmd())])

  const attach = async (lineId: string, list: FileList | null) => {
    if (!list) return
    setMessage(null)
    try {
      const ids: string[] = []
      for (const f of [...list]) ids.push(await addFile(await fileToStored(f)))
      setLines((ls) => ls.map((l) => (l.id === lineId ? { ...l, receiptIds: [...l.receiptIds, ...ids] } : l)))
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'ファイルを付けられませんでした')
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">{existing ? '立替経費を直す' : '立替経費を申請する'}</h1>
      {existing?.status === 'returned' && (
        <Notice kind="info">差し戻し: {existing.history.findLast((h) => h.action === 'return')?.comment}</Notice>
      )}
      {message && <Notice kind="error">{message}</Notice>}
      {flash && !message && <Notice kind="ok">{flash}</Notice>}
      {trip && (
        <Notice kind="info">
          出張「<Link to={`/trips/${trip.id}`} className="underline">{trip.destination}</Link>」の精算です。日当・宿泊費は旅費規程で入っています。交通費などは「明細を足す」で入れてください。
        </Notice>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <Card>
          <Field label="目的(件名)" error={errors.find((e) => e.field === 'title')?.message}>
            <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例: 取引先訪問(横浜)" />
          </Field>
          <div className="mt-5 space-y-4" data-tour="expense-lines">
            {lines.map((l, i) => categoryOf(l.category).isTravelAllowance ? (
              <AutoLineView key={l.id} index={i} line={toLine(l)} settings={settings} />
            ) : (
              <LineEditor
                key={l.id} index={i} value={l} errors={errors} settings={settings} cards={myCards} canRemove={lines.length > 1}
                onChange={(next) => updateLine(i, next)} onRemove={() => removeLine(i)} onAttach={(f) => void attach(l.id, f)}
              />
            ))}
            {lines.length < MAX_LINES && <Button variant="secondary" onClick={addLine}>明細を足す</Button>}
          </div>
          <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <Button onClick={() => void save(true)} disabled={busy}>申請する</Button>
            <Button variant="secondary" onClick={() => void save(false)} disabled={busy}>下書き保存</Button>
            <Link to={existing ? `/expenses/${existing.id}` : '/expenses'} className="px-3 py-2 text-sm text-slate-600 hover:underline">やめる</Link>
          </div>
        </Card>
        <div className="space-y-4">
          <Card title="合計と控除の見込み">
            <DeductionSummary lines={input.lines} settings={settings} />
          </Card>
          <Card title="承認経路(申請すると決まります)">
            <RouteView route={buildRoute(me, view.employees, total, settings)} employees={view.employees} />
            <p className="mt-2 text-xs text-slate-500">合計が {settings.upperApprovalThreshold.toLocaleString('ja-JP')} 円以上なら、上長の上長の承認も要ります。</p>
          </Card>
        </div>
      </div>
    </div>
  )
}
