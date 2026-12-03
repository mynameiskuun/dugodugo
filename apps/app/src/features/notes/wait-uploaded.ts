/**
 * NOTE-05 (1) 공유로 받은 항목을 노트에 담으려면 원본이 서버에 있어야 한다(RLS가 원본 소유를 확인).
 * 공유 저장은 오프라인 대기열로 먼저 들어가므로, 그 아이템의 생성 작업이 대기열에서 빠질 때까지(업로드 완료) 잠깐 기다린다.
 */
import type { QueueOp } from '@/lib/offline-queue/queue';

type Store = { getState: () => { ops: readonly QueueOp[] }; subscribe: (fn: (s: { ops: readonly QueueOp[] }) => void) => () => void };

type Pending = (ops: readonly QueueOp[], itemId: string) => boolean;
const createPending: Pending = (ops, itemId) => ops.some((o) => o.id === itemId && o.kind === 'create');
/** 스크린샷 올리기 작업 (노트에 담을 때 복사할 장) */
const shotsPending: Pending = (ops, itemId) => ops.some((o) => o.id === itemId && o.kind === 'shot_add');

/** 업로드되면 true, timeoutMs 안에 안 되면(오프라인 등) false */
export function waitUploaded(store: Store, itemId: string, timeoutMs: number, pending: Pending = createPending): Promise<boolean> {
  const uploaded = (ops: readonly QueueOp[], id: string) => !pending(ops, id);
  if (uploaded(store.getState().ops, itemId)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      unsubscribe();
      resolve(false);
    }, timeoutMs);
    const unsubscribe = store.subscribe((s) => {
      if (!uploaded(s.ops, itemId)) return;
      clearTimeout(timer);
      unsubscribe();
      resolve(true);
    });
  });
}

/**
 * 2026-12-03 노트 스크린샷: 공유로 받은 이미지가 다 올라가야 노트에 복사된다 → 잠깐 더 기다린다.
 * 시간 안에 못 올라가도 항목은 담는다(그 장은 빠짐) — 기다린 결과를 돌려줄 뿐 막지 않는다
 */
export function waitShotsUploaded(store: Store, itemId: string, timeoutMs: number): Promise<boolean> {
  return waitUploaded(store, itemId, timeoutMs, shotsPending);
}
