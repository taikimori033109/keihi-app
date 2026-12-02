// ============================================================
// データ: JSON の書き出し・読み込み・初期データに戻す
// ============================================================
import { useState } from 'react'
import { useApp } from '@/app/AppState'
import { DataFormatError } from '@/data/schema'

export default function DataPage() {
  const { exportData, importData, resetToSeed } = useApp()
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)

  const download = async () => {
    const blob = new Blob([await exportData()], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `keihi-data-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const upload = async (file: File | undefined) => {
    if (!file) return
    try {
      await importData(await file.text())
      setMessage({ kind: 'ok', text: '読み込みました' })
    } catch (e) {
      setMessage({ kind: 'error', text: e instanceof DataFormatError ? e.message : '読み込みに失敗しました' })
    }
  }

  const reset = async () => {
    if (!window.confirm('いまのデータを消して、初期データに戻します。よろしいですか？')) return
    await resetToSeed()
    setMessage({ kind: 'ok', text: '初期データに戻しました' })
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">データ</h1>
      {message && (
        <p role={message.kind === 'error' ? 'alert' : 'status'} className={`rounded-md px-3 py-2 text-sm ${message.kind === 'error' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>{message.text}</p>
      )}
      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <div>
          <h2 className="font-semibold text-slate-900">書き出し</h2>
          <p className="text-sm text-slate-600">いまのデータを JSON ファイルに保存します(領収書の画像も含みます)。</p>
          <button type="button" onClick={() => void download()} className="mt-2 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">JSON を書き出す</button>
        </div>
        <div>
          <h2 className="font-semibold text-slate-900">読み込み</h2>
          <p className="text-sm text-slate-600">書き出した JSON ファイルを読み込み、いまのデータと置き換えます。</p>
          <input type="file" accept="application/json,.json" aria-label="JSON ファイル" onChange={(e) => void upload(e.target.files?.[0])} className="mt-2 text-sm" />
        </div>
        <div data-tour="data-reset">
          <h2 className="font-semibold text-slate-900">初期データに戻す</h2>
          <p className="text-sm text-slate-600">デモの最初の状態に戻します。</p>
          <button type="button" onClick={() => void reset()} className="mt-2 rounded-md border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50">初期データに戻す</button>
        </div>
      </section>
    </div>
  )
}
