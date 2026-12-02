// ============================================================
// 領収書の画像: ファイルを保存できる形にする・保存したファイルを読み込む
// ============================================================
import { useEffect, useState } from 'react'
import { useApp } from '@/app/AppState'
import type { StoredFile } from '@/data/schema'

/** 1 ファイルの上限(縮小したあとの大きさ) */
export const MAX_FILE_BYTES = 3 * 1024 * 1024
const MAX_EDGE = 1600

const readAsDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result))
  r.onerror = () => reject(r.error ?? new Error('ファイルを読めません'))
  r.readAsDataURL(blob)
})

/** 写真が大きければ、長い辺を 1600px に縮めて JPEG にする(縮められない環境ではそのまま) */
async function shrinkImage(file: File, dataUrl: string): Promise<{ dataUrl: string; type: string }> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return { dataUrl, type: file.type }
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('画像を読めません')); img.src = dataUrl })
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight))
    if (scale === 1 && file.size <= 1024 * 1024) return { dataUrl, type: file.type }
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.naturalWidth * scale)
    canvas.height = Math.round(img.naturalHeight * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return { dataUrl, type: file.type }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.85), type: 'image/jpeg' }
  } catch {
    return { dataUrl, type: file.type }
  }
}

/** 選ばれたファイルを、保存できる形にする。画像と PDF だけ。大きすぎればエラー */
export async function fileToStored(file: File): Promise<Omit<StoredFile, 'id' | 'companyId' | 'addedAt'>> {
  if (!file.type.startsWith('image/') && file.type !== 'application/pdf') throw new Error('画像か PDF を選んでください')
  const shrunk = await shrinkImage(file, await readAsDataUrl(file))
  // data: URL の長さから、おおよその大きさを出す
  if (shrunk.dataUrl.length * 0.75 > MAX_FILE_BYTES) throw new Error('ファイルが大きすぎます(3MB まで)')
  return { name: file.name, type: shrunk.type, dataUrl: shrunk.dataUrl }
}

/** 添付ファイルを ID から読み込む */
export function useFiles(ids: readonly string[]): StoredFile[] {
  const { getFiles } = useApp()
  const [files, setFiles] = useState<StoredFile[]>([])
  const key = ids.join(',')
  useEffect(() => {
    let alive = true
    getFiles(key ? key.split(',') : []).then((f) => { if (alive) setFiles(f) }, () => { if (alive) setFiles([]) })
    return () => { alive = false }
  }, [key, getFiles])
  return files
}

