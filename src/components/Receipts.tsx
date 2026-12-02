// ============================================================
// 領収書の画像の表示(縮小表示・クリックで別タブ)
// ============================================================
import type { StoredFile } from '@/data/schema'

export function ReceiptThumbs({ files, onRemove }: { files: readonly StoredFile[]; onRemove?: (id: string) => void }) {
  if (files.length === 0) return <p className="text-sm text-slate-500">領収書の画像はありません</p>
  const open = (f: StoredFile) => {
    // data: URL は新しいタブで直接開けないブラウザがあるので、Blob にして開く
    fetch(f.dataUrl).then((r) => r.blob()).then((b) => window.open(URL.createObjectURL(b), '_blank', 'noopener'), () => {})
  }
  return (
    <ul className="flex flex-wrap gap-3">
      {files.map((f) => (
        <li key={f.id} className="w-36">
          <button type="button" onClick={() => open(f)} className="block h-36 w-36 overflow-hidden rounded-md border border-slate-200 bg-slate-50" title={`${f.name} を開く`}>
            {f.type.startsWith('image/')
              ? <img src={f.dataUrl} alt={f.name} className="h-full w-full object-contain" />
              : <span className="flex h-full items-center justify-center text-sm text-slate-600">PDF</span>}
          </button>
          <p className="mt-1 truncate text-xs text-slate-600" title={f.name}>{f.name}</p>
          {onRemove && <button type="button" onClick={() => onRemove(f.id)} className="text-xs text-rose-600 hover:underline" aria-label={`${f.name} を外す`}>外す</button>}
        </li>
      ))}
    </ul>
  )
}
