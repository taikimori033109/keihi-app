// ============================================================
// 会社の設定(管理者だけ): 上長の上長の承認が要る金額・インボイスの少額特例
//   変えた設定は、これから申請するものに効く(承認待ちの申請の経路は変えない)
// ============================================================
import { useState } from 'react'
import { useApp } from '@/app/AppState'
import { Button, Card, Notice } from '@/components/ui'
import { canEditSettings, validateSettings } from '@/domain/settings'
import { SMALL_AMOUNT_SPECIAL } from '@/domain/invoice'

export default function SettingsPage() {
  const { view, me, updateSettings } = useApp()
  const company = view.company!
  const [threshold, setThreshold] = useState(String(company.settings.upperApprovalThreshold))
  const [smallAmount, setSmallAmount] = useState(company.settings.smallAmountSpecial)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)

  if (!canEditSettings(me, company.id)) {
    return <Notice kind="error">会社の設定を変えられるのは管理者だけです。上の「操作する人」を管理者に切り替えてください。</Notice>
  }

  const save = async () => {
    const amount = threshold.normalize('NFKC').replace(/[,\s円]/g, '')
    const next = { upperApprovalThreshold: amount === '' ? 0 : Number(amount), smallAmountSpecial: smallAmount }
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
            <input className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" inputMode="numeric" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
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
          <Button onClick={() => void save()}>保存する</Button>
        </div>
      </Card>
    </div>
  )
}
