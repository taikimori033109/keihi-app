// ============================================================
// 立替経費の詳細: 中身・領収書・控除の見込み・承認経路・履歴と、立場に合った操作
//   申請者: 直す・申請する・消す(下書き)・取り下げる(承認待ち)
//   自分の番の人: 承認する・差し戻す(理由が要る)
// ============================================================
import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useApp } from '@/app/AppState'
import { DeductionSummary, RouteView } from '@/components/ExpenseFacts'
import { ReceiptThumbs } from '@/components/Receipts'
import { useFiles } from '@/components/receipt-file'
import { dateTime, todayYmd, yen, ymd } from '@/components/format'
import { Button, Card, Notice, StatusBadge } from '@/components/ui'
import { buildRoute, isEditable, isMyTurn, isSelfCheck } from '@/domain/approval'
import { changeText, inputDeadline, isLateInput, revisionFileIds, wasEverSubmitted } from '@/domain/ebook'
import { APPROVAL_STEP_LABEL, categoryOf, expenseDeduction, expenseTotal, HISTORY_ACTION_LABEL, expenseReceiptIds, type Expense, type ExpenseLine } from '@/domain/expense'
import { deductionLabel, TAX_CATEGORY_LABEL, type Deduction } from '@/domain/invoice'
import { cardLabel, type CorporateCard } from '@/domain/card'

function LineView({ index, line, deduction, card }: { index: number; line: ExpenseLine; deduction: Deduction; card: CorporateCard | undefined }) {
  const files = useFiles(line.receiptIds)
  return (
    <li className="rounded-md border border-slate-200 p-4" aria-label={`明細 ${index + 1}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium text-slate-900">{index + 1}. {line.payee}<span className="ml-2 text-sm font-normal text-slate-500">{categoryOf(line.category).label}</span></p>
        <p className="font-medium tabular-nums">{yen(line.amount)}</p>
      </div>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
        <dt className="text-slate-500">支払った日</dt><dd>{ymd(line.date)}</dd>
        {line.memo && <><dt className="text-slate-500">内容</dt><dd>{line.memo}</dd></>}
        <dt className="text-slate-500">支払い方法</dt><dd>{card ? cardLabel(card) : '立替'}</dd>
        <dt className="text-slate-500">税区分</dt><dd>{TAX_CATEGORY_LABEL[line.taxCategory]}</dd>
        <dt className="text-slate-500">登録番号</dt><dd>{line.invoiceNumber ?? 'なし'}</dd>
        <dt className="text-slate-500">控除</dt><dd>{deductionLabel(deduction)}(控除できる税額 {yen(deduction.deductible)})</dd>
      </dl>
      <div className="mt-3"><ReceiptThumbs files={files} /></div>
      {files.filter((f) => f.addedAt && isLateInput(line.date, todayYmd(new Date(f.addedAt)))).map((f) => (
        <p key={f.id} className="mt-1 text-xs text-amber-800">
          「{f.name}」は入力期間(取引日から 2 か月と 7 営業日・{ymd(inputDeadline(line.date))} まで)を過ぎて付けられています
        </p>
      ))}
    </li>
  )
}

/** 訂正の履歴(一度申請したあとに直したもの)と、訂正で外した領収書 */
function RevisionList({ expense }: { expense: Expense }) {
  const { view } = useApp()
  const ids = revisionFileIds(expense)
  const files = useFiles(ids)
  const removed = files.filter((f) => !expenseReceiptIds(expense).includes(f.id))
  const nameOf = (id: string) => view.employees.find((e) => e.id === id)?.name ?? '(不明)'
  const fileName = (id: string) => files.find((f) => f.id === id)?.name ?? id
  return (
    <Card title={`訂正の履歴(${expense.revisions.length} 回)`} tour="revisions">
      <ol className="space-y-3 text-sm">
        {expense.revisions.map((r, i) => (
          <li key={i}>
            <p className="text-slate-500"><span className="tabular-nums">{dateTime(r.at)}</span> {nameOf(r.actorId)}</p>
            <ul className="mt-1 list-disc pl-5 text-slate-700">
              {r.changes.map((c, n) => <li key={n}>{changeText(c, fileName)}</li>)}
            </ul>
          </li>
        ))}
      </ol>
      {removed.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-medium text-slate-700">訂正で外した領収書(記録として残しています)</p>
          <ReceiptThumbs files={removed} />
        </div>
      )}
    </Card>
  )
}

export default function ExpenseDetailPage() {
  const { id } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { view, me, submitExpense, approveExpense, returnExpense, withdrawExpense, deleteDraft } = useApp()
  const x = view.expenses.find((e) => e.id === id)
  const [comment, setComment] = useState('')
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    () => (location.state as { flash?: string } | null)?.flash ? { kind: 'ok', text: (location.state as { flash: string }).flash } : null,
  )
  const [busy, setBusy] = useState(false)

  if (!x) return <Notice kind="error">申請が見つかりません(別の会社の申請か、消された申請です)。<Link to="/expenses" className="underline">一覧へ</Link></Notice>

  const nameOf = (eid: string) => view.employees.find((e) => e.id === eid)?.name ?? '(不明)'
  const settings = view.company!.settings
  const trip = x.tripId ? view.trips.find((t) => t.id === x.tripId) : undefined
  const deduction = expenseDeduction(x, settings)
  const mine = x.applicantId === me.id
  const myTurn = isMyTurn(x, me, view.employees)
  // 下書き・差し戻しは、いま申請したらこうなる経路を見せる
  const route = x.status === 'draft' ? buildRoute(view.employees.find((e) => e.id === x.applicantId) ?? me, view.employees, expenseTotal(x), settings) : x.route

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true)
    setMessage(null)
    try {
      await fn()
      setMessage({ kind: 'ok', text: ok })
      setComment('')
    } catch (e) {
      setMessage({ kind: 'error', text: e instanceof Error ? e.message : '操作できませんでした' })
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!window.confirm('この下書きを消します。よろしいですか？')) return
    try {
      await deleteDraft(x.id)
      navigate('/expenses')
    } catch (e) {
      setMessage({ kind: 'error', text: e instanceof Error ? e.message : '消せませんでした' })
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold text-slate-900">{x.title || '(件名なし)'}</h1>
        <StatusBadge status={x.status} />
      </div>
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      {x.journalExportedAt && me.isAccounting && <p className="text-sm text-slate-600">仕訳: {dateTime(x.journalExportedAt)} に書き出し済み</p>}
      {trip && (
        <p className="text-sm text-slate-600">
          出張「<Link to={`/trips/${trip.id}`} className="text-sky-700 hover:underline">{trip.destination}</Link>」({ymd(trip.startDate)} 〜 {ymd(trip.endDate)})の精算です。
        </p>
      )}

      {myTurn && (
        <Card title={`あなたの番です(${APPROVAL_STEP_LABEL[x.route[x.currentStep].kind]})`}>
          {x.route[x.currentStep].kind === 'accounting' && isSelfCheck(x, view.employees) && mine && (
            <p className="mb-2 text-sm text-amber-900">ほかに経理の担当がいないため、申請者のあなたが確認します。</p>
          )}
          <label className="block text-sm">
            <span className="text-slate-700">コメント(差し戻すときは必須)</span>
            <textarea className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" rows={2} value={comment} onChange={(e) => setComment(e.target.value)} />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void run(() => approveExpense(x.id, comment), '承認しました')}>承認する</Button>
            <Button variant="danger" disabled={busy} onClick={() => void run(() => returnExpense(x.id, comment), '差し戻しました')}>差し戻す</Button>
          </div>
        </Card>
      )}

      {mine && (isEditable(x) || x.status === 'pending') && (
        <div className="flex flex-wrap gap-2">
          {isEditable(x) && <Link to={`/expenses/${x.id}/edit`} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">直す</Link>}
          {isEditable(x) && <Button disabled={busy} onClick={() => void run(() => submitExpense(x.id), '申請しました')}>申請する</Button>}
          {x.status === 'draft' && !wasEverSubmitted(x) && <Button variant="danger" disabled={busy} onClick={() => void remove()}>下書きを消す</Button>}
          {x.status === 'pending' && <Button variant="secondary" disabled={busy} onClick={() => void run(() => withdrawExpense(x.id), '取り下げました(下書きに戻りました)')}>取り下げる</Button>}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <Card title={`明細(${x.lines.length} 件)`}>
          <p className="mb-3 text-sm text-slate-600">申請者: {nameOf(x.applicantId)}</p>
          <ol className="space-y-4">
            {x.lines.map((l, i) => <LineView key={l.id} index={i} line={l} deduction={deduction.lines[i]} card={view.cards.find((c) => c.id === l.cardId)} />)}
          </ol>
        </Card>
        <div className="space-y-4">
          <Card title="合計と控除の見込み"><DeductionSummary lines={x.lines} settings={settings} /></Card>
          <Card title="承認経路" tour="approval-route"><RouteView route={route} expense={x} employees={view.employees} /></Card>
        </div>
      </div>

      {x.revisions.length > 0 && <RevisionList expense={x} />}

      <Card title="履歴">
        {x.history.length === 0 ? <p className="text-sm text-slate-500">まだ申請していません</p> : (
          <ol className="space-y-2 text-sm">
            {x.history.map((h, i) => (
              <li key={i} className="flex flex-wrap gap-x-3">
                <span className="text-slate-500 tabular-nums">{dateTime(h.at)}</span>
                <span className="font-medium">{HISTORY_ACTION_LABEL[h.action]}{h.stepKind && `(${APPROVAL_STEP_LABEL[h.stepKind]})`}</span>
                <span>{nameOf(h.actorId)}</span>
                {h.comment && <span className="w-full text-slate-600 sm:w-auto">「{h.comment}」</span>}
              </li>
            ))}
          </ol>
        )}
      </Card>
      <Link to="/expenses" className="inline-block text-sm text-sky-700 hover:underline">← 立替経費の一覧へ</Link>
    </div>
  )
}
