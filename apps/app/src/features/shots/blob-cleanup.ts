/**
 * 업로드·OCR이 끝난 장의 기기 이미지를 지운다 (PRD 11장 오프라인 보관의 뒷정리).
 * 순서가 중요하다 — 틀리면 업로드 전 이미지를 지워 스크린샷이 영구히 사라진다:
 * 1) 저장된 대기열을 다 불러올 때까지 기다린다 (앱 시작 직후엔 대기열이 비어 보인다)
 * 2) 기기 이미지 목록을 **먼저** 읽고
 * 3) 그다음 대기열·OCR 작업·추가 중인 장을 읽는다 → 2) 이후에 추가된 장은 목록에 없어 지워지지 않고,
 *    2) 이전에 추가된 장은 3)에 반영돼 있다.
 */
import { orphanBlobIds, type QueueOp } from '@/lib/offline-queue/queue';

export type BlobCleanupDeps = {
  ready: () => Promise<void>;
  keys: () => Promise<string[]>;
  readOps: () => readonly QueueOp[];
  readOcrPending: () => ReadonlySet<string>;
  /** 이미지는 저장했지만 아직 대기열·작업에 올리기 전인 장 */
  inProgress: ReadonlySet<string>;
  remove: (id: string) => Promise<void>;
};

/** 지운 id 목록. 예외를 밖으로 던지지 않는다 */
export async function runBlobCleanup(deps: BlobCleanupDeps): Promise<string[]> {
  try {
    await deps.ready();
    const keys = await deps.keys();
    const keep = new Set([...deps.readOcrPending(), ...deps.inProgress]);
    const orphans = orphanBlobIds(keys, deps.readOps(), keep);
    await Promise.all(orphans.map((id) => deps.remove(id)));
    return orphans;
  } catch {
    return [];
  }
}
