/**
 * SHOT-01·02·03·05 스크린샷 쓰기 — 의존성을 주입받아 실제 대기열 병합 함수로 테스트한다 (shots-api.ts가 실제 값을 넣어 부른다).
 * 1) 고른 파일을 먼저 모두 줄인다(prepare). 하나도 못 열면 아무것도 만들지 않는다 (빈 아이템 방지, SHOT-05).
 * 2) 장마다: 기기에 이미지 저장 → OCR 작업 → 대기열 shot_add. 저장 중인 장은 inProgress에 넣어 정리(blob-cleanup)가 지우지 않게.
 */
import type { DisplayShot, QueueOp } from '@/lib/offline-queue/queue';
import { nextSortOrder } from '@/lib/offline-queue/queue';

import type { OcrJob } from './ocr-jobs';
import { SHOT_MAX } from './shot-limits';

export type ShotWriteDeps = {
  prepare: (file: Blob) => Promise<Blob>;
  putBlob: (id: string, blob: Blob) => Promise<void>;
  removeBlob: (id: string) => Promise<void>;
  addOp: (op: QueueOp) => Promise<void>;
  readJobs: () => OcrJob[];
  writeJobs: (jobs: OcrJob[]) => void;
  ocrSupported: boolean;
  newId: () => string;
  now: () => string;
  inProgress: Set<string>;
};

export type AddShotsResult = { added: number; failed: number; skipped: number };

/** 넣을 수 있는 만큼(10장 - 지금 장수)만 골라 줄인다 */
async function prepareFiles(deps: ShotWriteDeps, files: readonly Blob[], room: number) {
  const picked = files.slice(0, Math.max(0, room));
  const blobs: Blob[] = [];
  let failed = 0;
  for (const file of picked) {
    try {
      blobs.push(await deps.prepare(file));
    } catch {
      failed += 1;
    }
  }
  return { blobs, failed, skipped: files.length - picked.length };
}

async function commitShots(deps: ShotWriteDeps, userId: string, itemId: string, blobs: readonly Blob[], firstSort: number) {
  let sortOrder = firstSort;
  let added = 0;
  let failed = 0;
  for (const blob of blobs) {
    const shotId = deps.newId();
    deps.inProgress.add(shotId);
    try {
      await deps.putBlob(shotId, blob);
      if (deps.ocrSupported) deps.writeJobs([...deps.readJobs(), { shotId, itemId, userId, attempts: 0 }]);
      await deps.addOp({ opId: deps.newId(), kind: 'shot_add', id: itemId, userId, at: deps.now(), data: { shotId, sortOrder } });
      sortOrder += 1;
      added += 1;
    } catch {
      failed += 1;
      deps.writeJobs(deps.readJobs().filter((j) => j.shotId !== shotId));
      await deps.removeBlob(shotId).catch(() => {});
    } finally {
      deps.inProgress.delete(shotId);
    }
  }
  return { added, failed };
}

/** 기존 아이템에 스크린샷 추가. current = 지금 이 아이템의 장(삭제 대기 중인 장 포함 — 서버에는 아직 있다) */
export async function addShotsWith(
  deps: ShotWriteDeps,
  userId: string,
  itemId: string,
  files: readonly Blob[],
  current: readonly Pick<DisplayShot, 'sort_order'>[],
): Promise<AddShotsResult> {
  const prepared = await prepareFiles(deps, files, SHOT_MAX - current.length);
  const committed = await commitShots(deps, userId, itemId, prepared.blobs, nextSortOrder(current));
  return { added: committed.added, failed: prepared.failed + committed.failed, skipped: prepared.skipped };
}

/** SHOT-05 스크린샷만으로 아이템 만들기 (링크 없음, 제목은 S-INPUT에서). 한 장도 못 열면 만들지 않고 id null */
export async function createShotItemWith(
  deps: ShotWriteDeps,
  userId: string,
  files: readonly Blob[],
): Promise<{ id: string | null } & AddShotsResult> {
  const prepared = await prepareFiles(deps, files, SHOT_MAX);
  if (!prepared.blobs.length) return { id: null, added: 0, failed: prepared.failed, skipped: prepared.skipped };
  const id = deps.newId();
  const data = { id, url: null, url_raw: null, platform: null, is_closed: false, title: null, category_id: null, memo: null };
  await deps.addOp({ opId: deps.newId(), kind: 'create', id, userId, at: deps.now(), data });
  const committed = await commitShots(deps, userId, id, prepared.blobs, 0);
  return { id, added: committed.added, failed: prepared.failed + committed.failed, skipped: prepared.skipped };
}
