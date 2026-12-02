// ============================================================
// 仕訳(経理だけ): 承認済みの立替経費から仕訳を作り、会計ソフトの取り込み用の CSV を書き出す
//   期間(明細の支払った日)で絞る。書き出した申請には印をつけ、次からは既定で除く(二重の取り込みを防ぐ)
// ============================================================
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useApp } from '@/app/AppState'
import { yen, ymd, todayYmd } from '@/components/format'
import { Button, Card, Notice } from '@/components/ui'
import { DEDUCTION_BASIS_LABEL } from '@/domain/invoice'
import { buildJournal, encodeJournal, JOURNAL_FORMATS, journalCsv, taxNotation, type JournalFormat } from '@/domain/journal'

/** 今月の 1 日と末日 */
function thisMonth(): { from: string; to: string } {
  const [y, m] = todayYmd().split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const mm = String(m).padStart(2, '0')
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, '0')}` }
}

export default function JournalPage() {
  const { view, me, markJournalExported } = useApp()
  const [range, setRange] = useState(thisMonth)
  const [includeExported, setIncludeExported] = useState(false)
  const [format, setFormat] = useState<JournalFormat>('generic')
  const [mark, setMark] = useState(true)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)

  const settings = view.company?.settings
  const result = useMemo(
    () => settings ? buildJournal(view.expenses, { ...range, includeExported }, { settings, employees: view.employees, cards: view.cards }) : { entries: [], errors: [] },
    [view, settings, range, includeExported],
  )

  if (!me.isAccounting) return <Notice kind="error">仕訳を書き出せるのは経理の担当だけです。上の「操作する人」を経理の担当に切り替えてください。</Notice>

  const fmt = JOURNAL_FORMATS.find((f) => f.id === format)!
  const total = result.entries.reduce((s, e) => s + e.amount, 0)
  const expenseIds = [...new Set(result.entries.map((e) => e.expenseId))]

  const download = async () => {
    setMessage(null)
    const { bytes, unmappable } = encodeJournal(format, journalCsv(format, result.entries))
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `仕訳_${format}_${range.from}_${range.to}.csv`
    a.click()
    URL.revokeObjectURL(url)
    try {
      if (mark) await markJournalExported(expenseIds)
      const notes = [`${result.entries.length} 行の仕訳を書き出しました`]
      if (mark) notes.push(`${expenseIds.length} 件の申請に書き出し済みの印をつけました`)
      if (unmappable.length > 0) notes.push(`Shift_JIS に無い文字(${unmappable.join(' ')})は「?」にしました`)
      setMessage({ kind: 'ok', text: notes.join('。') })
    } catch (e) {
      setMessage({ kind: 'error', text: e instanceof Error ? e.message : '印をつけられませんでした' })
    }
  }

  const inputCls = 'mt-1 block rounded-md border border-slate-300 bg-white px-2 py-1.5'
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">仕訳の書き出し</h1>
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      <Card tour="journal-settings">
        <div className="flex flex-wrap items-end gap-4 text-sm">
          <label><span className="text-slate-600">期間(支払った日)の始め</span><input type="date" className={inputCls} value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} /></label>
          <label><span className="text-slate-600">終わり</span><input type="date" className={inputCls} value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} /></label>
          <label>
            <span className="text-slate-600">会計ソフト</span>
            <select className={inputCls} value={format} onChange={(e) => setFormat(e.target.value as JournalFormat)}>
              {JOURNAL_FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 pb-2"><input type="checkbox" checked={includeExported} onChange={(e) => setIncludeExported(e.target.checked)} />書き出し済みも含める</label>
        </div>
        <p className="mt-2 text-xs text-slate-500">{fmt.note}(文字コード: {fmt.encoding === 'shift_jis' ? 'Shift_JIS' : 'UTF-8'})。取り込み形式はソフトの改定で変わることがあるので、取り込む前に各ソフトのテンプレートで確かめてください。</p>
      </Card>

      {result.errors.length > 0 && <Notice kind="error">{result.errors.join('。')}。会社の設定の勘定科目を確かめてください</Notice>}

      <Card title={`仕訳(${result.entries.length} 行・${expenseIds.length} 件の申請・合計 ${yen(total)})`}>
        {result.entries.length === 0 ? <p className="text-sm text-slate-500">この期間に、書き出す承認済みの申請はありません</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="py-2 pr-3 font-medium">計上日</th><th className="py-2 pr-3 font-medium">借方</th><th className="py-2 pr-3 font-medium">貸方(補助)</th>
                  <th className="py-2 pr-3 text-right font-medium">金額</th><th className="py-2 pr-3 font-medium">税区分</th><th className="py-2 pr-3 font-medium">控除</th><th className="py-2 font-medium">摘要</th>
                </tr>
              </thead>
              <tbody>
                {result.entries.map((e) => {
                  const x = view.expenses.find((v) => v.id === e.expenseId)
                  return (
                    <tr key={e.lineId} className="border-b border-slate-100 last:border-0">
                      <td className="py-2 pr-3 whitespace-nowrap">{ymd(e.date)}</td>
                      <td className="py-2 pr-3 whitespace-nowrap">{e.debit.name}</td>
                      <td className="py-2 pr-3">{e.credit.name}<span className="block text-xs text-slate-500">{e.creditSub}</span></td>
                      <td className="py-2 pr-3 text-right tabular-nums">{yen(e.amount)}</td>
                      <td className="py-2 pr-3 whitespace-nowrap">{taxNotation(format, e)}</td>
                      <td className="py-2 pr-3 text-xs">{DEDUCTION_BASIS_LABEL[e.deduction.basis]}{e.deduction.basis !== 'notTaxable' && ` ${e.deduction.percent}%`}</td>
                      <td className="py-2">
                        <Link to={`/expenses/${e.expenseId}`} className="text-sky-700 hover:underline">{e.description}</Link>
                        {x?.journalExportedAt && <span className="ml-1 text-xs text-slate-500">(書き出し済み)</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 text-sm">
          <Button disabled={result.entries.length === 0} onClick={() => void download()}>CSV を書き出す</Button>
          <label className="flex items-center gap-2"><input type="checkbox" checked={mark} onChange={(e) => setMark(e.target.checked)} />書き出した申請に印をつける</label>
        </div>
      </Card>
    </div>
  )
}
