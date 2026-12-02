// ============================================================
// 承認の画面部品(立替経費・出張申請で共通): 自分の番のときの承認・差し戻し、履歴
// ============================================================
import { useState } from 'react'
import type { Approvable } from '@/domain/approval'
import { isSelfCheck } from '@/domain/approval'
import { APPROVAL_STEP_LABEL, HISTORY_ACTION_LABEL } from '@/domain/expense'
import type { Employee } from '@/domain/types'
import { Button, Card } from './ui'
import { dateTime } from './format'

/** 自分の番のときに出す: コメントと「承認する」「差し戻す」 */
export function ApprovalPanel({ item, me, employees, busy, onApprove, onReturn }: {
  item: Approvable
  me: Employee
  employees: readonly Employee[]
  busy: boolean
  /** 成功したら true を返す(コメント欄を空にする) */
  onApprove: (comment: string) => Promise<boolean>
  onReturn: (comment: string) => Promise<boolean>
}) {
  const [comment, setComment] = useState('')
  const step = item.route[item.currentStep]
  if (!step) return null
  const run = async (fn: (c: string) => Promise<boolean>) => { if (await fn(comment)) setComment('') }
  return (
    <Card title={`あなたの番です(${APPROVAL_STEP_LABEL[step.kind]})`}>
      {step.kind === 'accounting' && item.applicantId === me.id && isSelfCheck(item, employees) && (
        <p className="mb-2 text-sm text-amber-900">ほかに経理の担当がいないため、申請者のあなたが確認します。</p>
      )}
      <label className="block text-sm">
        <span className="text-slate-700">コメント(差し戻すときは必須)</span>
        <textarea className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2" rows={2} value={comment} onChange={(e) => setComment(e.target.value)} />
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void run(onApprove)}>承認する</Button>
        <Button variant="danger" disabled={busy} onClick={() => void run(onReturn)}>差し戻す</Button>
      </div>
    </Card>
  )
}

export function HistoryList({ item, employees }: { item: Approvable; employees: readonly Employee[] }) {
  const nameOf = (id: string) => employees.find((e) => e.id === id)?.name ?? '(不明)'
  if (item.history.length === 0) return <p className="text-sm text-slate-500">まだ申請していません</p>
  return (
    <ol className="space-y-2 text-sm">
      {item.history.map((h, i) => (
        <li key={i} className="flex flex-wrap gap-x-3">
          <span className="text-slate-500 tabular-nums">{dateTime(h.at)}</span>
          <span className="font-medium">{HISTORY_ACTION_LABEL[h.action]}{h.stepKind && `(${APPROVAL_STEP_LABEL[h.stepKind]})`}</span>
          <span>{nameOf(h.actorId)}</span>
          {h.comment && <span className="w-full text-slate-600 sm:w-auto">「{h.comment}」</span>}
        </li>
      ))}
    </ol>
  )
}
