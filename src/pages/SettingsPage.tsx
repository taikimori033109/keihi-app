// ============================================================
// 会社の設定(管理者だけ): 上長の上長の承認が要る金額・インボイスの少額特例・旅費規程・勘定科目
//   変えた設定は、これから申請するものに効く(承認待ちの申請の経路は変えない)
// ============================================================
import { useState } from 'react'
import { useApp } from '@/app/AppState'
import { Button, Card, Notice } from '@/components/ui'
import { canEditSettings, validateSettings } from '@/domain/settings'
import { SMALL_AMOUNT_SPECIAL } from '@/domain/invoice'
import { EXPENSE_CATEGORIES } from '@/domain/expense'
import type { Account } from '@/domain/accounts'

/** 金額の入力(全角・カンマ・「円」を許す)を整数にする。空なら NaN(確認で弾く) */
const toInt = (v: string) => {
  const t = v.normalize('NFKC').replace(/[,\s円%]/g, '')
  return t === '' ? Number.NaN : Number(t)
}

const inputCls = 'w-full rounded-md border border-slate-300 px-3 py-2'

function AccountSelect({ label, accounts, value, onChange }: { label: string; accounts: readonly Account[]; value: string; onChange: (v: string) => void }) {
  return (
    <select aria-label={label} className="w-40 rounded-md border border-slate-300 bg-white px-2 py-1.5" value={value} onChange={(e) => onChange(e.target.value)}>
      {accounts.map((a) => <option key={a.id} value={a.id}>{a.name || '(名前なし)'}</option>)}
    </select>
  )
}

export default function SettingsPage() {
  const { view, me, updateSettings } = useApp()
  const company = view.company!
  const [threshold, setThreshold] = useState(String(company.settings.upperApprovalThreshold))
  const [smallAmount, setSmallAmount] = useState(company.settings.smallAmountSpecial)
  const [grades, setGrades] = useState(() => company.settings.travel.grades.map((g) => ({ ...g, dailyAllowance: String(g.dailyAllowance), lodging: String(g.lodging) })))
  const [dayTripPercent, setDayTripPercent] = useState(String(company.settings.travel.dayTripPercent))
  const [acc, setAcc] = useState(() => structuredClone(company.settings.accounts))
  const [newAccountSeq, setNewAccountSeq] = useState(1)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)

  if (!canEditSettings(me, company.id)) {
    return <Notice kind="error">会社の設定を変えられるのは管理者だけです。上の「操作する人」を管理者に切り替えてください。</Notice>
  }

  const setGrade = (i: number, k: 'label' | 'dailyAllowance' | 'lodging', v: string) => setGrades((gs) => gs.map((g, n) => (n === i ? { ...g, [k]: v } : g)))

  const save = async () => {
    const amount = threshold.normalize('NFKC').replace(/[,\s円]/g, '')
    const next = {
      upperApprovalThreshold: amount === '' ? 0 : Number(amount),
      smallAmountSpecial: smallAmount,
      travel: {
        grades: grades.map((g) => ({ id: g.id, label: g.label.trim(), dailyAllowance: toInt(g.dailyAllowance), lodging: toInt(g.lodging) })),
        dayTripPercent: toInt(dayTripPercent),
      },
      accounts: { ...acc, accounts: acc.accounts.map((a) => ({ ...a, name: a.name.trim(), code: a.code.normalize('NFKC').trim() })) },
    }
    const errors = validateSettings(next)
    if (errors.length > 0) { setMessage({ kind: 'error', text: errors[0].message }); return }
    try {
      await updateSettings(next)
      setMessage({ kind: 'ok', text: '設定を保存しました。これから申請するものに効きます' })
    } catch (e) {
      setMessage({ kind: 'error', text: e instanceof Error ? e.message : '保存できませんでした' })
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">会社の設定</h1>
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      <Card title={company.name}>
        <div className="space-y-5 text-sm">
          <label className="block max-w-xs">
            <span className="font-medium text-slate-700">上長の上長の承認が要る金額(税込・以上)</span>
            <input className={`mt-1 ${inputCls}`} inputMode="numeric" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={smallAmount} onChange={(e) => setSmallAmount(e.target.checked)} />
            <span>
              <span className="font-medium text-slate-700">インボイスの少額特例を使う</span>
              <span className="block text-xs text-slate-500">
                税込 {SMALL_AMOUNT_SPECIAL.belowAmount.toLocaleString('ja-JP')} 円未満の支払いは、適格請求書が無くても全額を控除します({SMALL_AMOUNT_SPECIAL.until.replaceAll('-', '/')} まで)。
                基準期間の課税売上高が 1 億円以下などの会社が対象です。
              </span>
            </span>
          </label>
        </div>
      </Card>
      <Card title="旅費規程(国内出張)">
        <p className="mb-3 text-sm text-slate-600">旅費の区分ごとの日当(1 日)と宿泊費(1 泊・定額)です。社員の区分で、出張の概算と精算の金額が決まります。</p>
        <div className="overflow-x-auto">
          <table className="w-full max-w-xl text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr><th className="py-1 pr-2 font-medium">区分</th><th className="py-1 pr-2 font-medium">日当(円)</th><th className="py-1 font-medium">宿泊費(円)</th></tr>
            </thead>
            <tbody>
              {grades.map((g, i) => (
                <tr key={g.id}>
                  <td className="py-1 pr-2"><input aria-label={`区分 ${i + 1} の名前`} className={inputCls} value={g.label} onChange={(e) => setGrade(i, 'label', e.target.value)} /></td>
                  <td className="py-1 pr-2"><input aria-label={`${g.label}の日当`} inputMode="numeric" className={inputCls} value={g.dailyAllowance} onChange={(e) => setGrade(i, 'dailyAllowance', e.target.value)} /></td>
                  <td className="py-1"><input aria-label={`${g.label}の宿泊費`} inputMode="numeric" className={inputCls} value={g.lodging} onChange={(e) => setGrade(i, 'lodging', e.target.value)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <label className="mt-4 block max-w-xs text-sm">
          <span className="font-medium text-slate-700">日帰りの日当の割合(%)</span>
          <input className={`mt-1 ${inputCls}`} inputMode="numeric" value={dayTripPercent} onChange={(e) => setDayTripPercent(e.target.value)} />
        </label>
        <p className="mt-3 text-xs text-slate-500">規程にもとづく日当・宿泊費は「出張旅費等の特例」で、適格請求書が無くても全額を控除します。</p>
      </Card>
      <Card title="勘定科目(仕訳)">
        <p className="mb-3 text-sm text-slate-600">仕訳の CSV に使う勘定科目です。名前は会計ソフトの科目名に合わせてください。</p>
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="mb-1 text-sm font-semibold text-slate-800">勘定科目のマスタ</h3>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500"><tr><th className="py-1 pr-2 font-medium">名前</th><th className="py-1 font-medium">コード</th></tr></thead>
              <tbody>
                {acc.accounts.map((a, i) => (
                  <tr key={a.id}>
                    <td className="py-1 pr-2"><input aria-label={`勘定科目 ${i + 1} の名前`} className={inputCls} value={a.name} onChange={(e) => setAcc((s) => ({ ...s, accounts: s.accounts.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)) }))} /></td>
                    <td className="py-1"><input aria-label={`勘定科目 ${i + 1} のコード`} className={inputCls} value={a.code} onChange={(e) => setAcc((s) => ({ ...s, accounts: s.accounts.map((x, n) => (n === i ? { ...x, code: e.target.value } : x)) }))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button type="button" className="mt-2 text-sm text-sky-700 hover:underline" onClick={() => {
              setAcc((s) => ({ ...s, accounts: [...s.accounts, { id: `custom-${Date.now()}-${newAccountSeq}`, code: '', name: '' }] }))
              setNewAccountSeq((n) => n + 1)
            }}>勘定科目を足す</button>
          </div>
          <div>
            <h3 className="mb-1 text-sm font-semibold text-slate-800">経費の種類 → 勘定科目</h3>
            <div className="space-y-1.5 text-sm">
              {EXPENSE_CATEGORIES.map((c) => (
                <label key={c.id} className="flex items-center justify-between gap-3">
                  <span className="text-slate-700">{c.label}</span>
                  <AccountSelect label={`${c.label}の勘定科目`} accounts={acc.accounts} value={acc.byCategory[c.id]} onChange={(v) => setAcc((s) => ({ ...s, byCategory: { ...s.byCategory, [c.id]: v } }))} />
                </label>
              ))}
              <label className="flex items-center justify-between gap-3 border-t border-slate-100 pt-2">
                <span className="text-slate-700">貸方: 立替(社員に払う)</span>
                <AccountSelect label="立替の貸方の勘定科目" accounts={acc.accounts} value={acc.reimburseCredit} onChange={(v) => setAcc((s) => ({ ...s, reimburseCredit: v }))} />
              </label>
              <label className="flex items-center justify-between gap-3">
                <span className="text-slate-700">貸方: 法人カード払い</span>
                <AccountSelect label="法人カードの貸方の勘定科目" accounts={acc.accounts} value={acc.cardCredit} onChange={(v) => setAcc((s) => ({ ...s, cardCredit: v }))} />
              </label>
            </div>
          </div>
        </div>
      </Card>
      <Button onClick={() => void save()}>保存する</Button>
    </div>
  )
}
