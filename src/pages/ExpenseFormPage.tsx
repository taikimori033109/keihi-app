// ============================================================
// 立替経費の入力(新しく作る・下書き / 差し戻しを直す)
//   入力しながら、控除の見込みと承認経路を見せる。「下書き保存」と「申請する」
// ============================================================
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useApp } from '@/app/AppState'
import { DeductionSummary, RouteView } from '@/components/ExpenseFacts'
import { ReceiptThumbs } from '@/components/Receipts'
import { fileToStored, useFiles } from '@/components/receipt-file'
import { todayYmd } from '@/components/format'
import { Button, Card, Notice } from '@/components/ui'
import { buildRoute, isEditable } from '@/domain/approval'
import { categoryOf, EXPENSE_CATEGORIES, validateExpenseInput, type ExpenseCategoryId, type ExpenseInput, type InputError } from '@/domain/expense'
import { normalizeInvoiceNumber, TAX_CATEGORY_LABEL, type TaxCategory } from '@/domain/invoice'

/** 画面の入力欄の値(金額・登録番号は文字のまま持つ) */
interface FormValues {
  date: string
  category: ExpenseCategoryId
  payee: string
  purpose: string
  amount: string
  taxCategory: TaxCategory
  invoiceNumber: string
  receiptIds: string[]
}

const toInput = (v: FormValues): ExpenseInput => {
  const inv = normalizeInvoiceNumber(v.invoiceNumber)
  const amount = v.amount.normalize('NFKC').replace(/[,\s円]/g, '')
  return {
    date: v.date, category: v.category, payee: v.payee.trim(), purpose: v.purpose.trim(),
    amount: amount === '' ? 0 : Number(amount), taxCategory: v.taxCategory,
    invoiceNumber: inv === '' ? null : inv, receiptIds: v.receiptIds,
  }
}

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

export default function ExpenseFormPage() {
  const { id } = useParams()
  const { view, me, saveDraft, submitExpense, addFile } = useApp()
  const navigate = useNavigate()
  const existing = id ? view.expenses.find((x) => x.id === id) : undefined

  const [values, setValues] = useState<FormValues>(() => existing
    ? { ...existing, amount: String(existing.amount), invoiceNumber: existing.invoiceNumber ?? '' }
    : { date: todayYmd(), category: 'train', payee: '', purpose: '', amount: '', taxCategory: 'standard10', invoiceNumber: '', receiptIds: [] })
  const [errors, setErrors] = useState<InputError[]>([])
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const files = useFiles(values.receiptIds)

  if (id && (!existing || existing.applicantId !== me.id || !isEditable(existing))) {
    return <Notice kind="error">この申請は直せません(見つからない・本人でない・承認待ちか承認済み)。<Link to="/expenses" className="underline">一覧へ</Link></Notice>
  }

  const set = <K extends keyof FormValues>(k: K, v: FormValues[K]) => setValues((s) => ({ ...s, [k]: v }))
  const input = toInput(values)
  const errorOf = (f: keyof ExpenseInput) => errors.find((e) => e.field === f)?.message
  const settings = view.company!.settings

  const save = async (andSubmit: boolean) => {
    setMessage(null)
    const errs = validateExpenseInput(input, todayYmd())
    // 下書きは、金額の形と登録番号の形だけ確かめる(途中でも保存できるように)
    const blocking = andSubmit ? errs : errs.filter((e) => e.field === 'invoiceNumber' || (e.field === 'amount' && input.amount !== 0))
    setErrors(blocking)
    if (blocking.length > 0) return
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

  const attach = async (list: FileList | null) => {
    if (!list) return
    setMessage(null)
    try {
      const ids: string[] = []
      for (const f of [...list]) ids.push(await addFile(await fileToStored(f)))
      setValues((s) => ({ ...s, receiptIds: [...s.receiptIds, ...ids] }))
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
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <Card>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="支払った日" error={errorOf('date')}>
              <input type="date" className={inputCls} value={values.date} max={todayYmd()} onChange={(e) => set('date', e.target.value)} />
            </Field>
            <Field label="種類">
              <select className={inputCls} value={values.category} onChange={(e) => {
                const c = e.target.value as ExpenseCategoryId
                setValues((s) => ({ ...s, category: c, taxCategory: categoryOf(c).defaultTax }))
              }}>
                {EXPENSE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </Field>
            <Field label="支払先" error={errorOf('payee')}>
              <input className={inputCls} value={values.payee} onChange={(e) => set('payee', e.target.value)} placeholder="例: 架空鉄道" />
            </Field>
            <Field label="金額(税込)" error={errorOf('amount')}>
              <input className={inputCls} inputMode="numeric" value={values.amount} onChange={(e) => set('amount', e.target.value)} placeholder="例: 1340" />
            </Field>
            <div className="sm:col-span-2">
              <Field label="目的" error={errorOf('purpose')}>
                <input className={inputCls} value={values.purpose} onChange={(e) => set('purpose', e.target.value)} placeholder="例: 取引先訪問(往復)" />
              </Field>
            </div>
            <Field label="税区分">
              <select className={inputCls} value={values.taxCategory} onChange={(e) => set('taxCategory', e.target.value as TaxCategory)}>
                {(Object.keys(TAX_CATEGORY_LABEL) as TaxCategory[]).map((t) => <option key={t} value={t}>{TAX_CATEGORY_LABEL[t]}</option>)}
              </select>
            </Field>
            <Field label="登録番号(適格請求書)" error={errorOf('invoiceNumber')} hint="領収書に「T」から始まる番号があれば入れます。無ければ空のまま">
              <input className={inputCls} value={values.invoiceNumber} onChange={(e) => set('invoiceNumber', e.target.value)} placeholder="T0000000000000" />
            </Field>
          </div>
          <div className="mt-5 space-y-2">
            <p className="text-sm font-medium text-slate-700">領収書</p>
            <ReceiptThumbs files={files} onRemove={(rid) => set('receiptIds', values.receiptIds.filter((r) => r !== rid))} />
            <input type="file" accept="image/*,application/pdf" multiple aria-label="領収書を付ける" onChange={(e) => { void attach(e.target.files); e.target.value = '' }} className="text-sm" />
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button onClick={() => void save(true)} disabled={busy}>申請する</Button>
            <Button variant="secondary" onClick={() => void save(false)} disabled={busy}>下書き保存</Button>
            <Link to={existing ? `/expenses/${existing.id}` : '/expenses'} className="px-3 py-2 text-sm text-slate-600 hover:underline">やめる</Link>
          </div>
        </Card>
        <div className="space-y-4">
          <Card title="控除の見込み">
            <DeductionSummary input={input} settings={settings} />
          </Card>
          <Card title="承認経路(申請すると決まります)">
            <RouteView route={buildRoute(me, view.employees, input.amount, settings)} employees={view.employees} />
            <p className="mt-2 text-xs text-slate-500">{settings.upperApprovalThreshold.toLocaleString('ja-JP')} 円以上は、上長の上長の承認も要ります。</p>
          </Card>
        </div>
      </div>
    </div>
  )
}
