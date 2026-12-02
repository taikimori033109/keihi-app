// ============================================================
// 電子帳簿の検索(経理・管理者): 取引年月日・取引金額・取引先で、保存している取引(申請の明細と領収書)を探す
//   日付と金額は範囲で、項目は組み合わせて探せる(電子帳簿保存法の検索の要件)
// ============================================================
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useApp } from '@/app/AppState'
import { yen, ymd } from '@/components/format'
import { Card, Notice, StatusBadge } from '@/components/ui'
import { EMPTY_QUERY, searchRecords, validateQuery, type RecordQuery } from '@/domain/ebook'

const toAmount = (v: string): number | null => {
  const t = v.normalize('NFKC').replace(/[,\s円]/g, '')
  return t === '' || !/^\d+$/.test(t) ? null : Number(t)
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-sm"><span className="text-slate-600">{label}</span><span className="mt-1 block">{children}</span></label>
}
const inputCls = 'w-full rounded-md border border-slate-300 bg-white px-2 py-1.5'

export default function RecordsPage() {
  const { view, me } = useApp()
  const [form, setForm] = useState({ dateFrom: '', dateTo: '', amountMin: '', amountMax: '', payee: '' })
  const query: RecordQuery = { ...EMPTY_QUERY, dateFrom: form.dateFrom, dateTo: form.dateTo, amountMin: toAmount(form.amountMin), amountMax: toAmount(form.amountMax), payee: form.payee }
  const errors = validateQuery(query)
  const results = errors.length > 0 ? [] : searchRecords(view.expenses, query)

  if (!me.isAccounting && !me.isAdmin) return <Notice kind="error">電子帳簿の検索は、経理の担当と管理者が使う画面です。</Notice>

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }))
  const nameOf = (id: string) => view.employees.find((e) => e.id === id)?.name ?? '(不明)'
  const total = results.reduce((s, r) => s + r.line.amount, 0)

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">電子帳簿の検索</h1>
      <Card tour="records-search">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Field label="取引日(から)"><input type="date" className={inputCls} value={form.dateFrom} onChange={(e) => set('dateFrom', e.target.value)} /></Field>
          <Field label="取引日(まで)"><input type="date" className={inputCls} value={form.dateTo} onChange={(e) => set('dateTo', e.target.value)} /></Field>
          <Field label="金額(から)"><input inputMode="numeric" className={inputCls} value={form.amountMin} onChange={(e) => set('amountMin', e.target.value)} placeholder="円" /></Field>
          <Field label="金額(まで)"><input inputMode="numeric" className={inputCls} value={form.amountMax} onChange={(e) => set('amountMax', e.target.value)} placeholder="円" /></Field>
          <div className="sm:col-span-2"><Field label="取引先(一部でよい)"><input className={inputCls} value={form.payee} onChange={(e) => set('payee', e.target.value)} placeholder="例: ダミー" /></Field></div>
        </div>
        <p className="mt-2 text-xs text-slate-500">申請した取引(申請していない下書きは除く)を探します。一度申請した申請は消せず、訂正は履歴に残ります。</p>
      </Card>
      {errors.length > 0 && <Notice kind="error">{errors.join('。')}</Notice>}
      <Card title={`見つかった取引(${results.length} 件・合計 ${yen(total)})`}>
        {results.length === 0 ? <p className="text-sm text-slate-500">条件に合う取引はありません</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="py-2 pr-3 font-medium">取引日</th><th className="py-2 pr-3 font-medium">取引先</th><th className="py-2 pr-3 text-right font-medium">金額</th>
                  <th className="py-2 pr-3 font-medium">申請</th><th className="py-2 pr-3 font-medium">申請者</th><th className="py-2 pr-3 font-medium">領収書</th><th className="py-2 font-medium">状態</th>
                </tr>
              </thead>
              <tbody>
                {results.map(({ expense, line }) => (
                  <tr key={line.id} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 pr-3 whitespace-nowrap">{ymd(line.date)}</td>
                    <td className="py-2 pr-3">{line.payee}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{yen(line.amount)}</td>
                    <td className="py-2 pr-3">
                      <Link to={`/expenses/${expense.id}`} className="text-sky-700 hover:underline">{expense.title || '(件名なし)'}</Link>
                      {expense.revisions.length > 0 && <span className="ml-1 rounded bg-slate-100 px-1.5 text-xs text-slate-600">訂正あり</span>}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">{nameOf(expense.applicantId)}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{line.receiptIds.length > 0 ? `${line.receiptIds.length} 枚` : <span className="text-slate-400">なし</span>}</td>
                    <td className="py-2"><StatusBadge status={expense.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
