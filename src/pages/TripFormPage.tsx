// ============================================================
// 出張申請の入力(新しく作る・下書き / 差し戻しを直す)
//   入力しながら、概算(交通費の見込み + 日当 + 宿泊費)と承認経路(概算の合計で決まる)を見せる
// ============================================================
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useApp } from '@/app/AppState'
import { RouteView } from '@/components/ExpenseFacts'
import { TripEstimateView } from '@/components/TripEstimate'
import { todayYmd } from '@/components/format'
import { Button, Card, Notice } from '@/components/ui'
import { buildRoute, isEditable } from '@/domain/approval'
import { tripEstimate, validateTripInput, type TripInput, type TripInputError } from '@/domain/travel'

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <div className="text-sm">
      <label className="block">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="mt-1 block">{children}</span>
      </label>
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  )
}

const inputCls = 'w-full rounded-md border border-slate-300 bg-white px-3 py-2'

export default function TripFormPage() {
  const { id } = useParams()
  const { view, me, saveTripDraft, submitTrip } = useApp()
  const navigate = useNavigate()
  const existing = id ? view.trips.find((t) => t.id === id) : undefined

  const [values, setValues] = useState(() => existing
    ? { destination: existing.destination, purpose: existing.purpose, startDate: existing.startDate, endDate: existing.endDate, transportEstimate: String(existing.transportEstimate) }
    : { destination: '', purpose: '', startDate: todayYmd(), endDate: todayYmd(), transportEstimate: '' })
  const [errors, setErrors] = useState<TripInputError[]>([])
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (id && (!existing || existing.applicantId !== me.id || !isEditable(existing))) {
    return <Notice kind="error">この出張申請は直せません(見つからない・本人でない・承認待ちか承認済み)。<Link to="/trips" className="underline">一覧へ</Link></Notice>
  }

  const set = (k: keyof typeof values, v: string) => setValues((s) => ({ ...s, [k]: v }))
  const transport = values.transportEstimate.normalize('NFKC').replace(/[,\s円]/g, '')
  const input: TripInput = {
    destination: values.destination.trim(), purpose: values.purpose.trim(), startDate: values.startDate, endDate: values.endDate,
    transportEstimate: transport === '' ? 0 : Number(transport),
  }
  const settings = view.company!.settings
  const errorOf = (f: keyof TripInput) => errors.find((e) => e.field === f)?.message

  const save = async (andSubmit: boolean) => {
    setMessage(null)
    const errs = validateTripInput(input)
    // 下書きは、交通費の見込みの形だけ確かめる(途中でも保存できるように)
    const blocking = andSubmit ? errs : errs.filter((e) => e.field === 'transportEstimate')
    setErrors(blocking)
    if (blocking.length > 0) return
    setBusy(true)
    try {
      const savedId = await saveTripDraft(existing?.id ?? null, input)
      if (andSubmit) await submitTrip(savedId)
      navigate(`/trips/${savedId}`, { state: { flash: andSubmit ? '出張を申請しました' : '下書きを保存しました' } })
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '保存できませんでした')
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">{existing ? '出張申請を直す' : '出張を申請する'}</h1>
      {existing?.status === 'returned' && <Notice kind="info">差し戻し: {existing.history.findLast((h) => h.action === 'return')?.comment}</Notice>}
      {message && <Notice kind="error">{message}</Notice>}
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <Card>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="行き先" error={errorOf('destination')}>
              <input className={inputCls} value={values.destination} onChange={(e) => set('destination', e.target.value)} placeholder="例: 大阪" />
            </Field>
            <Field label="交通費の見込み(往復・円)" error={errorOf('transportEstimate')}>
              <input className={inputCls} inputMode="numeric" value={values.transportEstimate} onChange={(e) => set('transportEstimate', e.target.value)} placeholder="例: 29000" />
            </Field>
            <div className="sm:col-span-2">
              <Field label="目的" error={errorOf('purpose')}>
                <input className={inputCls} value={values.purpose} onChange={(e) => set('purpose', e.target.value)} placeholder="例: 取引先との商談" />
              </Field>
            </div>
            <Field label="出発日" error={errorOf('startDate')}>
              <input type="date" className={inputCls} value={values.startDate} onChange={(e) => {
                const v = e.target.value
                // 帰着日が出発日より前になったら、そろえる
                setValues((s) => ({ ...s, startDate: v, endDate: s.endDate < v ? v : s.endDate }))
              }} />
            </Field>
            <Field label="帰着日" error={errorOf('endDate')}>
              <input type="date" className={inputCls} value={values.endDate} min={values.startDate} onChange={(e) => set('endDate', e.target.value)} />
            </Field>
          </div>
          <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <Button onClick={() => void save(true)} disabled={busy}>申請する</Button>
            <Button variant="secondary" onClick={() => void save(false)} disabled={busy}>下書き保存</Button>
            <Link to={existing ? `/trips/${existing.id}` : '/trips'} className="px-3 py-2 text-sm text-slate-600 hover:underline">やめる</Link>
          </div>
        </Card>
        <div className="space-y-4">
          <Card title="概算">
            <TripEstimateView input={input} policy={settings.travel} gradeId={me.travelGradeId} />
          </Card>
          <Card title="承認経路(申請すると決まります)">
            <RouteView route={buildRoute(me, view.employees, tripEstimate(input, settings.travel, me.travelGradeId).total, settings)} employees={view.employees} />
            <p className="mt-2 text-xs text-slate-500">概算が {settings.upperApprovalThreshold.toLocaleString('ja-JP')} 円以上なら、上長の上長の承認も要ります。</p>
          </Card>
        </div>
      </div>
    </div>
  )
}
