/**
 * 업로드 전 스크린샷 이미지(리사이즈한 JPEG)를 기기에 보관한다 — 웹: IndexedDB.
 * 오프라인에서 붙인 장도 탭을 닫았다 열어도 남아 있다가, 연결되면 대기열이 올린다 (PRD 11장 "스크린샷 추가 오프라인 가능").
 * 업로드와 OCR이 모두 끝난 장은 지운다 (queue.ts orphanBlobIds).
 */
import type { ShotBlobStore } from './shot-blobs-types';

const STORE = 'blobs';
type Stored = { type: string; data: ArrayBuffer };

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

export function createIndexedDbShotBlobs(dbName = 'moa-shot-blobs'): ShotBlobStore {
  let db: Promise<IDBDatabase> | null = null;
  const conn = () => (db ??= open(dbName));
  return {
    async put(id, blob) {
      // Blob 자체 대신 바이트+형식으로 저장한다 — 일부 브라우저(구버전 iOS Safari)는 IndexedDB에 Blob 저장이 불안정했다
      const record: Stored = { type: blob.type, data: await blob.arrayBuffer() };
      await run(await conn(), 'readwrite', (s) => s.put(record, id));
    },
    async get(id) {
      const v = await run<unknown>(await conn(), 'readonly', (s) => s.get(id));
      if (!v || typeof v !== 'object') return null;
      const { type, data } = v as Partial<Stored>;
      if (!(data instanceof ArrayBuffer) && !ArrayBuffer.isView(data) && !(data && typeof (data as ArrayBuffer).byteLength === 'number')) return null;
      return new Blob([data as ArrayBuffer], { type: typeof type === 'string' ? type : 'image/jpeg' });
    },
    async remove(id) {
      await run(await conn(), 'readwrite', (s) => s.delete(id));
    },
    async keys() {
      const ks = await run<IDBValidKey[]>(await conn(), 'readonly', (s) => s.getAllKeys());
      return ks.map(String);
    },
  };
}

const memory = new Map<string, Blob>();
export const shotBlobs: ShotBlobStore =
  typeof indexedDB === 'undefined'
    ? {
        // 정적 렌더링(SSG) 중에는 저장소 없음
        put: async (id, b) => void memory.set(id, b),
        get: async (id) => memory.get(id) ?? null,
        remove: async (id) => void memory.delete(id),
        keys: async () => [...memory.keys()],
      }
    : createIndexedDbShotBlobs();
