/**
 * SHOT-01 "0~10장", SHOT-05 "스크린샷만으로 아이템 생성(link=null), 제목 규칙 동일(pending → S-INPUT)",
 * PRD 11장 "스크린샷 추가 오프라인 가능"(기기 보관 → 대기열), 기기 이미지 정리 순서(데이터 유실 방지).
 * 대기열은 실제 병합 함수(enqueue)로 반영해 결과 상태를 단언한다.
 */
import { applyOps, applyShotOps, enqueue, type QueueOp } from '@/lib/offline-queue/queue';

import { runBlobCleanup } from '../blob-cleanup';
import type { OcrJob } from '../ocr-jobs';
import { addShotsWith, createShotItemWith, type ShotWriteDeps } from '../shot-writer';

const U = 'user-a';
const good = (name: string) => new Blob([name], { type: 'image/png' });
const BROKEN = 'broken';

function env(over: Partial<ShotWriteDeps> = {}) {
  let n = 0;
  const state = { ops: [] as QueueOp[], jobs: [] as OcrJob[], blobs: new Map<string, Blob>() };
  const deps: ShotWriteDeps = {
    prepare: async (f) => {
      if ((await f.text()) === BROKEN) throw new Error('decode');
      return new Blob([`jpeg:${await f.text()}`], { type: 'image/jpeg' });
    },
    putBlob: async (id, b) => void state.blobs.set(id, b),
    removeBlob: async (id) => void state.blobs.delete(id),
    addOp: async (op) => void (state.ops = enqueue(state.ops, op)),
    readJobs: () => state.jobs,
    writeJobs: (j) => (state.jobs = j),
    ocrSupported: true,
    newId: () => `id${n++}`,
    now: () => '2026-12-01T00:00:00.000Z',
    inProgress: new Set(),
    ...over,
  };
  return { state, deps };
}

const shotAdds = (ops: QueueOp[]) => ops.filter((o): o is Extract<QueueOp, { kind: 'shot_add' }> => o.kind === 'shot_add');

describe('SHOT-01 스크린샷 추가 (addShotsWith)', () => {
  it('고른 장마다 기기에 줄인 이미지 보관 + OCR 작업 + 대기열 추가, 순서는 기존 다음부터', async () => {
    const { state, deps } = env();
    const result = await addShotsWith(deps, U, 'item', [good('a'), good('b')], [{ sort_order: 0 }, { sort_order: 3 }]);
    expect(result).toEqual({ added: 2, failed: 0, skipped: 0 });
    const adds = shotAdds(state.ops);
    expect(adds.map((o) => [o.id, o.data.sortOrder])).toEqual([
      ['item', 4],
      ['item', 5],
    ]);
    expect([...state.blobs.keys()]).toEqual(adds.map((o) => o.data.shotId));
    expect(await state.blobs.get(adds[0].data.shotId)!.text()).toBe('jpeg:a'); // 원본이 아니라 줄인 이미지
    expect(state.jobs.map((j) => j.shotId)).toEqual(adds.map((o) => o.data.shotId));
  });

  it('SHOT-01 경계: 8장이 있으면 3장 중 2장만 붙이고 1장은 건너뛴다', async () => {
    const { state, deps } = env();
    const eight = Array.from({ length: 8 }, (_, i) => ({ sort_order: i }));
    expect(await addShotsWith(deps, U, 'item', [good('a'), good('b'), good('c')], eight)).toEqual({ added: 2, failed: 0, skipped: 1 });
    expect(shotAdds(state.ops)).toHaveLength(2);
  });

  it('SHOT-01 경계: 이미 10장이면 하나도 붙이지 않는다', async () => {
    const { state, deps } = env();
    const ten = Array.from({ length: 10 }, (_, i) => ({ sort_order: i }));
    expect(await addShotsWith(deps, U, 'item', [good('a')], ten)).toEqual({ added: 0, failed: 0, skipped: 1 });
    expect(state.ops).toEqual([]);
    expect(state.blobs.size).toBe(0);
  });

  it('열지 못한 사진은 세고 건너뛴다 (나머지는 붙음)', async () => {
    const { state, deps } = env();
    expect(await addShotsWith(deps, U, 'item', [good(BROKEN), good('b')], [])).toEqual({ added: 1, failed: 1, skipped: 0 });
    expect(shotAdds(state.ops).map((o) => o.data.sortOrder)).toEqual([0]);
  });

  it('기기 저장이 실패하면 그 장은 대기열·OCR 작업에 남지 않는다', async () => {
    const { state, deps } = env({
      putBlob: async () => {
        throw new Error('quota');
      },
    });
    expect(await addShotsWith(deps, U, 'item', [good('a')], [])).toEqual({ added: 0, failed: 1, skipped: 0 });
    expect(state.ops).toEqual([]);
    expect(state.jobs).toEqual([]);
    expect(deps.inProgress.size).toBe(0);
  });

  it('대기열 기록이 실패하면 저장한 이미지와 OCR 작업을 되돌린다', async () => {
    const { state, deps } = env({
      addOp: async () => {
        throw new Error('idb');
      },
    });
    expect(await addShotsWith(deps, U, 'item', [good('a')], [])).toEqual({ added: 0, failed: 1, skipped: 0 });
    expect(state.blobs.size).toBe(0);
    expect(state.jobs).toEqual([]);
  });

  it('OCR을 지원하지 않는 기기면 OCR 작업을 만들지 않는다 (업로드는 한다)', async () => {
    const { state, deps } = env({ ocrSupported: false });
    await addShotsWith(deps, U, 'item', [good('a')], []);
    expect(state.jobs).toEqual([]);
    expect(shotAdds(state.ops)).toHaveLength(1);
  });
});

describe('SHOT-05 스크린샷만으로 저장 (createShotItemWith)', () => {
  it('링크 없는 제목 없는(pending) 아이템을 만들고 같은 id에 장을 붙인다', async () => {
    const { state, deps } = env();
    const result = await createShotItemWith(deps, U, [good('a'), good('b')]);
    expect(result).toMatchObject({ added: 2, failed: 0, skipped: 0 });
    const [item] = applyOps([], state.ops, U);
    expect(item).toMatchObject({ id: result.id, url: null, url_raw: null, platform: null, is_closed: false, title: null, status: 'pending' });
    expect(applyShotOps([], state.ops, U).map((s) => [s.item_id, s.sort_order])).toEqual([
      [result.id, 0],
      [result.id, 1],
    ]);
  });

  it('11장을 고르면 10장만 붙인다', async () => {
    const { state, deps } = env();
    const result = await createShotItemWith(deps, U, Array.from({ length: 11 }, (_, i) => good(`p${i}`)));
    expect(result).toMatchObject({ added: 10, skipped: 1 });
    expect(shotAdds(state.ops)).toHaveLength(10);
  });

  it('한 장도 열지 못하면 아이템을 만들지 않는다 (빈 아이템 방지)', async () => {
    const { state, deps } = env();
    expect(await createShotItemWith(deps, U, [good(BROKEN), good(BROKEN)])).toEqual({ id: null, added: 0, failed: 2, skipped: 0 });
    expect(state.ops).toEqual([]);
  });
});

describe('PRD 11장: 기기 이미지 정리가 업로드 전 장을 지우지 않는다 (runBlobCleanup)', () => {
  const add = (shotId: string, userId = U): QueueOp => ({ opId: shotId, kind: 'shot_add', id: 'i', userId, at: 'x', data: { shotId, sortOrder: 0 } });

  it('앱 시작 직후: 대기열을 다 불러올 때까지 기다린 뒤 판단한다 (불러오기 전에는 비어 보임)', async () => {
    let ops: QueueOp[] = [];
    let hydrate!: () => void;
    const ready = new Promise<void>((r) => (hydrate = () => r()));
    const removed: string[] = [];
    const run = runBlobCleanup({
      ready: () => ready,
      keys: async () => ['upload-pending', 'done'],
      readOps: () => ops,
      readOcrPending: () => new Set(),
      inProgress: new Set(),
      remove: async (id) => void removed.push(id),
    });
    ops = [add('upload-pending')]; // 저장된 대기열 불러오기 완료
    hydrate();
    expect(await run).toEqual(['done']);
    expect(removed).toEqual(['done']);
  });

  it('이미지 목록을 먼저 읽고 대기열을 나중에 읽는다 — 그 사이에 추가된 장은 지우지 않는다', async () => {
    let ops: QueueOp[] = [];
    const removed: string[] = [];
    await runBlobCleanup({
      ready: async () => {},
      keys: async () => {
        ops = [add('just-added')]; // 목록을 읽는 동안 다른 곳에서 장 추가가 끝남
        return ['just-added'];
      },
      readOps: () => ops,
      readOcrPending: () => new Set(),
      inProgress: new Set(),
      remove: async (id) => void removed.push(id),
    });
    expect(removed).toEqual([]);
  });

  it('저장 중(대기열 기록 전)인 장·OCR 대기 장·다른 사용자의 업로드 대기 장은 지우지 않는다', async () => {
    const removed: string[] = [];
    await runBlobCleanup({
      ready: async () => {},
      keys: async () => ['saving', 'ocr', 'other-user', 'orphan'],
      readOps: () => [add('other-user', 'user-b')],
      readOcrPending: () => new Set(['ocr']),
      inProgress: new Set(['saving']),
      remove: async (id) => void removed.push(id),
    });
    expect(removed).toEqual(['orphan']);
  });

  it('예외가 나도 밖으로 던지지 않는다', async () => {
    await expect(
      runBlobCleanup({
        ready: async () => {
          throw new Error('idb');
        },
        keys: async () => [],
        readOps: () => [],
        readOcrPending: () => new Set(),
        inProgress: new Set(),
        remove: async () => {},
      }),
    ).resolves.toEqual([]);
  });

  it('addShotsWith 진행 중에 정리가 돌아도 그 장은 남는다 (inProgress)', async () => {
    const { state, deps } = env();
    let cleaned: string[] = ['not-run'];
    deps.putBlob = async (id, b) => {
      state.blobs.set(id, b);
      cleaned = await runBlobCleanup({
        ready: async () => {},
        keys: async () => [...state.blobs.keys()],
        readOps: () => state.ops,
        readOcrPending: () => new Set(state.jobs.map((j) => j.shotId)),
        inProgress: deps.inProgress,
        remove: async (x) => void state.blobs.delete(x),
      });
    };
    await addShotsWith(deps, U, 'item', [good('a')], []);
    expect(cleaned).toEqual([]);
    expect(state.blobs.size).toBe(1);
  });
});
