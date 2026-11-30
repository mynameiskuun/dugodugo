import type { QueueOp } from './queue';
import type { QueueStorage } from './storage-types';

const STORE = 'kv';
const KEY = 'ops';

function open(dbName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(db: IDBDatabase, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** 웹: IndexedDB (CLAUDE.md 확정 결정). 탭을 닫았다 열어도 업로드 전 작업이 남는다 */
export function createIndexedDbQueueStorage(dbName = 'moa-offline-queue'): QueueStorage {
  let db: Promise<IDBDatabase> | null = null;
  const conn = () => (db ??= open(dbName));
  return {
    async load() {
      const value = await run<QueueOp[] | undefined>(await conn(), 'readonly', (s) => s.get(KEY));
      return Array.isArray(value) ? value : [];
    },
    async save(ops) {
      await run(await conn(), 'readwrite', (s) => s.put(ops, KEY));
    },
  };
}

export const queueStorage: QueueStorage =
  typeof indexedDB === 'undefined'
    ? { load: async () => [], save: async () => {} } // 정적 렌더링(SSG) 중에는 저장소 없음
    : createIndexedDbQueueStorage();
