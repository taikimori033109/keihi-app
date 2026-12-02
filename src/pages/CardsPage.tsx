// ============================================================
// 法人カード
//   カードを持つ人: 自分のカードの明細のうち、まだ申請していないものを選んで、申請(下書き)を作る
//   経理: カード会社の明細(CSV)を取り込み、申請の明細と突合する(自動で・手で・外す)
// ============================================================
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useApp } from '@/app/AppState'
import { yen, ymd } from '@/components/format'
import { Button, Card, Notice } from '@/components/ui'
import { cardLabel, decodeCsv, matchableLines, reconciliation, type CardTransaction, type CorporateCard } from '@/domain/card'

type Message = { kind: 'ok' | 'error'; text: string } | null

export default function CardsPage() {
  const { view, me } = useApp()
  const myCards = view.cards.filter((c) => c.holderId === me.id)
  const [message, setMessage] = useState<Message>(null)

  if (myCards.length === 0 && !me.isAccounting) {
    return <Notice kind="info">法人カードを持っている人と、経理の担当が使う画面です。</Notice>
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">法人カード</h1>
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      {myCards.map((c) => <MyCard key={c.id} card={c} onMessage={setMessage} />)}
      {me.isAccounting && <Reconcile onMessage={setMessage} />}
    </div>
  )
}

/** カードを持つ人: 未申請の明細を選んで申請を作る */
function MyCard({ card, onMessage }: { card: CorporateCard; onMessage: (m: Message) => void }) {
  const { view, createExpenseFromCard } = useApp()
  const navigate = useNavigate()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const txs = view.cardTransactions.filter((t) => t.cardId === card.id).sort((a, b) => b.date.localeCompare(a.date))
  const open = txs.filter((t) => t.match === null)

  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const create = async () => {
    setBusy(true)
    try {
      const id = await createExpenseFromCard([...selected])
      navigate(`/expenses/${id}/edit`, { state: { flash: 'カードの明細から申請を作りました。目的・種類・領収書を入れて申請してください' } })
    } catch (e) {
      onMessage({ kind: 'error', text: e instanceof Error ? e.message : '申請を作れませんでした' })
      setBusy(false)
    }
  }

  return (
    <Card title={`あなたのカード: ${cardLabel(card)}`}>
      {open.length === 0 ? <p className="text-sm text-slate-500">まだ申請していない明細はありません</p> : (
        <>
          <p className="mb-2 text-sm text-slate-600">まだ申請していない明細が {open.length} 件あります。選んで申請を作れます。</p>
          <ul className="divide-y divide-slate-100 text-sm">
            {open.map((t) => (
              <li key={t.id} className="py-1.5">
                <label className="flex items-center gap-3">
                  <input type="checkbox" checked={selected.has(t.id)} onChange={() => toggle(t.id)} aria-label={`${ymd(t.date)} ${t.merchant} ${yen(t.amount)}`} />
                  <span className="w-24 tabular-nums">{ymd(t.date)}</span>
                  <span className="flex-1">{t.merchant}</span>
                  <span className="tabular-nums">{yen(t.amount)}</span>
                </label>
              </li>
            ))}
          </ul>
          <Button className="mt-3" disabled={busy || selected.size === 0} onClick={() => void create()}>選んだ明細で申請を作る</Button>
        </>
      )}
      {txs.length > open.length && (
        <p className="mt-3 text-xs text-slate-500">申請済み・突合済みの明細: {txs.length - open.length} 件</p>
      )}
    </Card>
  )
}

/** 経理: 取り込みと突合 */
function Reconcile({ onMessage }: { onMessage: (m: Message) => void }) {
  const { view, importCardStatement, autoMatchCard, matchCardTransaction, unmatchCardTransaction } = useApp()
  const [cardId, setCardId] = useState(view.cards[0]?.id ?? '')
  const [busy, setBusy] = useState(false)
  const card = view.cards.find((c) => c.id === cardId)
  if (!card) return <Card title="カードの明細と突合"><p className="text-sm text-slate-500">この会社には法人カードがありません</p></Card>

  const r = reconciliation(card.id, view.cardTransactions, view.expenses)
  const candidates = matchableLines(card.id, view.expenses, view.cardTransactions)
  const holder = view.employees.find((e) => e.id === card.holderId)

  const run = async (fn: () => Promise<string>) => {
    setBusy(true)
    onMessage(null)
    try {
      onMessage({ kind: 'ok', text: await fn() })
    } catch (e) {
      onMessage({ kind: 'error', text: e instanceof Error ? e.message : '操作できませんでした' })
    } finally {
      setBusy(false)
    }
  }

  const upload = (file: File | undefined) => {
    if (!file) return
    void run(async () => {
      const text = decodeCsv(new Uint8Array(await file.arrayBuffer()))
      const res = await importCardStatement(card.id, text)
      const parts = [`${res.added} 件を取り込みました`]
      if (res.duplicates > 0) parts.push(`取り込み済みの ${res.duplicates} 件は飛ばしました`)
      if (res.errors.length > 0) parts.push(`読めなかった行: ${res.errors.map((e) => `${e.line} 行目(${e.message})`).join('、')}`)
      return parts.join('。')
    })
  }

  const downloadSample = () => {
    // デモ用: 取り込み済みの 1 件(重複として飛ばされる)と、新しい 2 件
    const first = view.cardTransactions.find((t) => t.cardId === card.id)
    const rows = [
      'ご利用日,ご利用店名,ご利用金額',
      ...(first ? [`${ymd(first.date)},${first.merchant},"${first.amount.toLocaleString('ja-JP')}"`] : []),
      '2026/11/28,ﾀﾞﾐｰｺｰﾋｰ,550',
      '2026/11/29,ｶｸｳﾃﾂﾄﾞｳ,"1,340"',
    ]
    const blob = new Blob(['﻿' + rows.join('\r\n') + '\r\n'], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `見本_カード明細_${card.last4}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Card title="カードの明細と突合(経理)" tour="card-reconcile">
      <div className="flex flex-wrap items-end gap-4 text-sm">
        <label className="block">
          <span className="text-slate-600">カード</span>
          <select aria-label="突合するカード" className="mt-1 block rounded-md border border-slate-300 bg-white px-2 py-1.5" value={card.id} onChange={(e) => setCardId(e.target.value)}>
            {view.cards.map((c) => <option key={c.id} value={c.id}>{cardLabel(c)}</option>)}
          </select>
        </label>
        <p className="text-slate-600">名義: {holder?.name ?? '(不明)'}</p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 border-y border-slate-100 py-3 text-sm">
        <label className="flex items-center gap-2">
          <span className="text-slate-700">カード会社の明細(CSV)</span>
          <input type="file" accept=".csv,text/csv" aria-label="カードの明細の CSV" disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = '' }} />
        </label>
        <button type="button" onClick={downloadSample} className="text-sky-700 hover:underline">見本の CSV</button>
        <Button disabled={busy || r.unmatchedTransactions.length === 0} onClick={() => void run(async () => `${await autoMatchCard(card.id)} 件を突合しました`)}>自動で突合</Button>
      </div>
      <p className="mt-2 text-xs text-slate-500">CSV の 1 行目は見出し(利用日・利用先・利用金額など)。取り込み済みの行は飛ばします。自動の突合は、同じ金額で日付の差が 3 日以内、候補が 1 つに決まるものだけです。</p>

      <h3 className="mt-4 text-sm font-semibold text-slate-800">カードの明細({r.matched.length + r.unmatchedTransactions.length} 件・突合済み {r.matched.length} 件)</h3>
      {r.matched.length + r.unmatchedTransactions.length === 0 ? <p className="mt-1 text-sm text-slate-500">まだ取り込んでいません</p> : (
        <ul className="mt-1 divide-y divide-slate-100 text-sm">
          {[...r.unmatchedTransactions, ...r.matched].sort((a, b) => b.date.localeCompare(a.date)).map((t) => (
            <TxRow key={t.id} tx={t} candidates={candidates} busy={busy}
              onMatch={(m) => void run(async () => { await matchCardTransaction(t.id, m); return '突合しました' })}
              onUnmatch={() => void run(async () => { await unmatchCardTransaction(t.id); return '突合を外しました' })} />
          ))}
        </ul>
      )}

      <h3 className="mt-4 text-sm font-semibold text-slate-800">カードの明細と結ばれていない申請({r.unmatchedLines.length} 件)</h3>
      {r.unmatchedLines.length === 0 ? <p className="mt-1 text-sm text-slate-500">ありません</p> : (
        <ul className="mt-1 divide-y divide-slate-100 text-sm">
          {r.unmatchedLines.map(({ expense, line }) => (
            <li key={line.id} className="flex flex-wrap gap-x-3 py-1.5">
              <span className="w-24 tabular-nums">{ymd(line.date)}</span>
              <Link to={`/expenses/${expense.id}`} className="text-sky-700 hover:underline">{expense.title || '(件名なし)'}</Link>
              <span className="flex-1">{line.payee}</span>
              <span className="tabular-nums">{yen(line.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function TxRow({ tx, candidates, busy, onMatch, onUnmatch }: {
  tx: CardTransaction
  candidates: ReturnType<typeof matchableLines>
  busy: boolean
  onMatch: (m: { expenseId: string; lineId: string }) => void
  onUnmatch: () => void
}) {
  const { view } = useApp()
  const [pick, setPick] = useState('')
  const matched = tx.match ? view.expenses.find((x) => x.id === tx.match!.expenseId) : undefined
  const matchedLine = matched?.lines.find((l) => l.id === tx.match!.lineId)
  // 金額が近い順に候補を並べる
  const options = [...candidates].sort((a, b) => Math.abs(a.line.amount - tx.amount) - Math.abs(b.line.amount - tx.amount))
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2" aria-label={`カードの明細 ${tx.merchant}`}>
      <span className="w-24 tabular-nums">{ymd(tx.date)}</span>
      <span className="min-w-32 flex-1">{tx.merchant}</span>
      <span className="w-24 text-right tabular-nums">{yen(tx.amount)}</span>
      {tx.match ? (
        <span className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">突合済み</span>
          {matched ? <Link to={`/expenses/${matched.id}`} className="text-sky-700 hover:underline">{matched.title || '(件名なし)'}{matched.status === 'draft' ? '(下書き)' : ''}</Link> : <span className="text-red-700">(申請が見つかりません)</span>}
          {matchedLine && matchedLine.amount !== tx.amount && <span className="text-xs text-red-700">金額が違います({yen(matchedLine.amount)})</span>}
          <button type="button" disabled={busy} onClick={onUnmatch} className="text-xs text-red-700 hover:underline">外す</button>
        </span>
      ) : (
        <span className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">未突合</span>
          {options.length > 0 && (
            <>
              <select aria-label={`${tx.merchant} と結ぶ申請の明細`} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs" value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">申請の明細を選ぶ</option>
                {options.map(({ expense, line }) => (
                  <option key={line.id} value={`${expense.id}/${line.id}`}>{ymd(line.date)} {line.payee} {yen(line.amount)}({expense.title || '件名なし'})</option>
                ))}
              </select>
              <button type="button" disabled={busy || pick === ''} onClick={() => { const [expenseId, lineId] = pick.split('/'); onMatch({ expenseId, lineId }) }} className="text-xs text-sky-700 hover:underline disabled:opacity-50">結ぶ</button>
            </>
          )}
        </span>
      )}
    </li>
  )
}
