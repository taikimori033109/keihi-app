// ============================================================
// 保存先(リポジトリ)。画面と業務ロジックはこのインターフェースだけを使う
//   本番はブラウザの IndexedDB。テストはメモリ版。将来サーバーの DB にするときも、ここを差し替える
// ============================================================
import { openDB, type IDBPDatabase } from 'idb'
import type { AppData } from './schema'

export interface Repository {
  /** 保存されたデータ(版の変換前の生の値)。無ければ null */
  load(): Promise<unknown | null>
  save(data: AppData): Promise<void>
  clear(): Promise<void>
}

export function createMemoryRepository(initial: unknown | null = null): Repository {
  let stored: unknown | null = initial === null ? null : structuredClone(initial)
  return {
    async load() { return stored === null ? null : structuredClone(stored) },
    async save(data) { stored = structuredClone(data) },
    async clear() { stored = null },
  }
}

const STORE = 'app'
const KEY = 'data'

export function createIndexedDbRepository(dbName = 'keihi-app'): Repository {
  let dbp: Promise<IDBPDatabase> | null = null
  const db = () => (dbp ??= openDB(dbName, 1, { upgrade(d) { d.createObjectStore(STORE) } }))
  return {
    async load() { return (await (await db()).get(STORE, KEY)) ?? null },
    async save(data) { await (await db()).put(STORE, data, KEY) },
    async clear() { await (await db()).delete(STORE, KEY) },
  }
}
