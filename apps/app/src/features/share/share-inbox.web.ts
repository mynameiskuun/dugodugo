/**
 * SHARE-02 공유로 받은 이미지 보관함 (IndexedDB moa-share-inbox) — 서비스 워커(public/sw.js handleShare)가 넣고 앱이 꺼낸다.
 * 기록 형식 { createdAt, total, files: [{ type, data: ArrayBuffer }] } 은 sw.js와 같아야 한다.
 */
import type { ShareInbox, SharedFiles } from './share-inbox-types';

const STORE = 'files';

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

/** sw.js가 넣은 기록 → 이미지 Blob 목록. 모양이 이상하면 null */
export function parseSharedRecord(v: unknown): SharedFiles | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as { total?: unknown; files?: unknown; rejected?: unknown };
  if (!Array.isArray(r.files)) return null;
  const files: Blob[] = [];
  for (const f of r.files as { type?: unknown; data?: unknown }[]) {
    const data = f?.data as ArrayBuffer | undefined;
    if (!data || typeof (data as ArrayBuffer).byteLength !== 'number') continue;
    files.push(new Blob([data], { type: typeof f.type === 'string' ? f.type : 'image/jpeg' }));
  }
  const total = typeof r.total === 'number' && r.total >= files.length ? r.total : files.length;
  const rejected = typeof r.rejected === 'number' && r.rejected > 0 ? r.rejected : 0;
  return { files, total, rejected };
}

export function createShareInbox(dbName = 'moa-share-inbox'): ShareInbox {
  let db: Promise<IDBDatabase> | null = null;
  const conn = () => (db ??= open(dbName));
  return {
    async take(id) {
      return parseSharedRecord(await run<unknown>(await conn(), 'readonly', (s) => s.get(id)));
    },
    async remove(id) {
      await run(await conn(), 'readwrite', (s) => s.delete(id));
    },
  };
}

export const shareInbox: ShareInbox =
  typeof indexedDB === 'undefined' ? { take: async () => null, remove: async () => {} } : createShareInbox();
