/**
 * NOTE-05 (1) 공유로 받은 항목을 노트에 담으려면 원본이 서버에 있어야 한다(RLS가 원본 소유를 확인).
 * 공유 저장은 오프라인 대기열로 먼저 들어가므로, 그 아이템의 생성 작업이 대기열에서 빠질 때까지(업로드 완료) 잠깐 기다린다.
 */
import type { QueueOp } from '@/lib/offline-queue/queue';

type Store = { getState: () => { ops: readonly QueueOp[] }; subscribe: (fn: (s: { ops: readonly QueueOp[] }) => void) => () => void };

const uploaded = (ops: readonly QueueOp[], itemId: string) => !ops.some((o) => o.id === itemId && o.kind === 'create');

/** 업로드되면 true, timeoutMs 안에 안 되면(오프라인 등) false */
export function waitUploaded(store: Store, itemId: string, timeoutMs: number): Promise<boolean> {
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
