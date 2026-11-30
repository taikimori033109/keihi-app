// ============================================================
// 保存先(リポジトリ)。画面と業務ロジックはこのインターフェースだけを使う
//   本番はブラウザの IndexedDB。テストはメモリ版。将来サーバーの DB にするときも、ここを差し替える
//   業務データ(AppData)は 1 つにまとめて保存し、領収書の画像などのファイルは 1 件ずつ別に保存する
// ============================================================
import { openDB, type IDBPDatabase } from 'idb'
import type { AppData, StoredFile } from './schema'

export interface Repository {
  /** 保存されたデータ(版の変換前の生の値)。無ければ null */
  load(): Promise<unknown | null>
  save(data: AppData): Promise<void>
  /** データとファイルをすべて消す */
  clear(): Promise<void>
  /** ファイル(ID で指定。無い ID は飛ばす) */
  getFiles(ids: readonly string[]): Promise<StoredFile[]>
  allFiles(): Promise<StoredFile[]>
  putFile(file: StoredFile): Promise<void>
  deleteFiles(ids: readonly string[]): Promise<void>
  /** ファイルをすべて入れ替える(読み込み・初期データに戻す) */
  replaceFiles(files: readonly StoredFile[]): Promise<void>
}

export function createMemoryRepository(initial: unknown | null = null, initialFiles: readonly StoredFile[] = []): Repository {
  let stored: unknown | null = initial === null ? null : structuredClone(initial)
  const files = new Map(initialFiles.map((f) => [f.id, structuredClone(f)]))
  return {
    async load() { return stored === null ? null : structuredClone(stored) },
    async save(data) { stored = structuredClone(data) },
    async clear() { stored = null; files.clear() },
    async getFiles(ids) { return ids.flatMap((id) => { const f = files.get(id); return f ? [structuredClone(f)] : [] }) },
    async allFiles() { return [...files.values()].map((f) => structuredClone(f)) },
    async putFile(file) { files.set(file.id, structuredClone(file)) },
    async deleteFiles(ids) { for (const id of ids) files.delete(id) },
    async replaceFiles(next) { files.clear(); for (const f of next) files.set(f.id, structuredClone(f)) },
  }
}

const STORE = 'app'
const FILES = 'files'
const KEY = 'data'

export function createIndexedDbRepository(dbName = 'keihi-app'): Repository {
  let dbp: Promise<IDBPDatabase> | null = null
  const db = () => (dbp ??= openDB(dbName, 2, {
    upgrade(d, oldVersion) {
      if (oldVersion < 1) d.createObjectStore(STORE)
      if (oldVersion < 2) d.createObjectStore(FILES, { keyPath: 'id' })
    },
  }))
  return {
    async load() { return (await (await db()).get(STORE, KEY)) ?? null },
    async save(data) { await (await db()).put(STORE, data, KEY) },
    async clear() {
      const tx = (await db()).transaction([STORE, FILES], 'readwrite')
      await Promise.all([tx.objectStore(STORE).delete(KEY), tx.objectStore(FILES).clear(), tx.done])
    },
    async getFiles(ids) {
      const d = await db()
      const found = await Promise.all(ids.map((id) => d.get(FILES, id) as Promise<StoredFile | undefined>))
      return found.filter((f): f is StoredFile => f !== undefined)
    },
    async allFiles() { return (await (await db()).getAll(FILES)) as StoredFile[] },
    async putFile(file) { await (await db()).put(FILES, file) },
    async deleteFiles(ids) {
      const tx = (await db()).transaction(FILES, 'readwrite')
      await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done])
    },
    async replaceFiles(next) {
      const tx = (await db()).transaction(FILES, 'readwrite')
      await Promise.all([tx.store.clear(), ...next.map((f) => tx.store.put(f)), tx.done])
    },
  }
}
