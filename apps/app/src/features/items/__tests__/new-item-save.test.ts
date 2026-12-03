/**
 * 링크 추가 화면 저장 (saveNewItem / attachToExisting). 실제 대기열 병합 함수(enqueue·applyOps·applyShotOps)와
 * 스크린샷 쓰기(addShotsWith)로 결과 상태를 단언한다.
 * 기대값: SHARE-02 "URL과 이미지가 함께 오면 하나의 아이템"(같은 규칙을 링크 추가 화면에도), SHOT-01 "0~10장",
 * 2026-12-01 결정 "[기존 항목 열기]여도 이미지는 기존 항목에", SHARE-07 "오프라인에서도 저장".
 */
import { addShotsWith, type ShotWriteDeps } from '@/features/shots/shot-writer';
import { applyOps, applyShotOps, enqueue, type DisplayShot, type QueueOp } from '@/lib/offline-queue/queue';

import { attachToExisting, saveNewItem, type NewItemDeps } from '../new-item-save';

const U = 'user-a';
const BROKEN = 'broken';
const AT = '2026-12-01T00:00:00.000Z';
const LINK = { url: 'https://www.instagram.com/reel/A/', url_raw: 'https://www.instagram.com/reel/A/?igsh=x', platform: 'instagram', is_closed: true } as const;
const blob = (t: string) => new Blob([t], { type: 'image/png' });
const shot = (itemId: string, i: number): DisplayShot => ({ id: `${itemId}-s${i}`, item_id: itemId, sort_order: i, storage_path: 'p', local: false });

function env(over: { currentShotsOf?: NewItemDeps['currentShotsOf']; cached?: DisplayShot[]; addShots?: NewItemDeps['addShots'] } = {}) {
  const state = { ops: [] as QueueOp[] };
  let n = 0;
  const writer: ShotWriteDeps = {
    prepare: async (f) => {
      if ((await f.text()) === BROKEN) throw new Error('decode');
      return new Blob([await f.arrayBuffer()], { type: 'image/jpeg' });
    },
    putBlob: async () => {},
    removeBlob: async () => {},
    addOp: async (op) => void (state.ops = enqueue(state.ops, op)),
    readJobs: () => [],
    writeJobs: () => {},
    ocrSupported: false,
    newId: () => `id${n++}`,
    now: () => AT,
    inProgress: new Set(),
  };
  const deps: NewItemDeps = {
    createItem: async (data) => {
      const id = `item${n++}`;
      state.ops = enqueue(state.ops, { opId: `c${id}`, kind: 'create', id, userId: U, at: AT, data: { id, ...data } });
      return id;
    },
    addShots: over.addShots ?? ((itemId, files, current) => addShotsWith(writer, U, itemId, files, current)),
    currentShotsOf: over.currentShotsOf ?? (async () => []),
    cachedShotsOf: (itemId) => (over.cached ?? []).filter((s) => s.item_id === itemId),
  };
  return { state, deps, items: () => applyOps([], state.ops, U), shots: () => applyShotOps([], state.ops, U) };
}

const data = { ...LINK, title: '성수 카페', category_id: null, memo: null };

describe('SHARE-02·SHOT-01 링크 추가 + 스크린샷 → 아이템 하나 (saveNewItem)', () => {
  it('링크 + 스크린샷 2장 → 링크 아이템 하나에 고른 순서대로 2장, 안내 없음', async () => {
    const e = env();
    const r = await saveNewItem(e.deps, data, [blob('a'), blob('b')]);
    expect(r).toEqual({ id: expect.any(String), note: null });
    expect(e.items()).toEqual([expect.objectContaining({ id: r.id, url: LINK.url, title: '성수 카페' })]);
    expect(e.shots().map((s) => [s.item_id, s.sort_order])).toEqual([
      [r.id, 0],
      [r.id, 1],
    ]);
  });

  it('스크린샷 0장 → 아이템만 (기존 링크 추가와 같음)', async () => {
    const e = env();
    const r = await saveNewItem(e.deps, data, []);
    expect(r.note).toBeNull();
    expect(e.items()).toHaveLength(1);
    expect(e.shots()).toEqual([]);
  });

  it('열지 못하는 이미지가 섞이면 나머지만 붙이고 아이템은 저장, "열지 못한 이미지" 안내', async () => {
    const e = env();
    const r = await saveNewItem(e.deps, data, [blob('a'), blob(BROKEN)]);
    expect(r.note).toBe('shot_failed');
    expect(e.items()).toHaveLength(1);
    expect(e.shots()).toHaveLength(1);
  });

  it('스크린샷 붙이기가 예외로 실패해도 아이템은 남기고 안내 (저장 버튼이 멈추지 않음)', async () => {
    const e = env({
      addShots: async () => {
        throw new Error('idb');
      },
    });
    const r = await saveNewItem(e.deps, data, [blob('a')]);
    expect(r.note).toBe('shot_failed');
    expect(e.items()).toHaveLength(1);
  });
});

describe('SHARE-09 결정(2026-12-01): 같은 링크가 있어 [기존 항목 열기] → 고른 스크린샷은 기존 항목에 (attachToExisting)', () => {
  const existing = 'old-item';

  it('8장 있는 항목에 3장 → 2장만 이어서 붙이고 "10장까지 저장돼요", 새 아이템은 만들지 않음', async () => {
    const e = env({ currentShotsOf: async (id) => Array.from({ length: 8 }, (_, i) => shot(id, i)) });
    const r = await attachToExisting(e.deps, existing, [blob('a'), blob('b'), blob('c')]);
    expect(r).toEqual({ id: existing, note: 'shot_limit' });
    expect(e.items()).toEqual([]);
    expect(e.shots().map((s) => [s.item_id, s.sort_order])).toEqual([
      [existing, 8],
      [existing, 9],
    ]);
  });

  it('오프라인(서버 장 목록을 못 읽음)이면 화면 목록으로 계산', async () => {
    const e = env({
      currentShotsOf: async () => {
        throw new Error('offline');
      },
      cached: [shot(existing, 0)],
    });
    const r = await attachToExisting(e.deps, existing, [blob('a')]);
    expect(r.note).toBeNull();
    expect(e.shots().map((s) => s.sort_order)).toEqual([1]);
  });

  it('고른 스크린샷이 없으면 아무것도 쓰지 않는다', async () => {
    const e = env();
    expect(await attachToExisting(e.deps, existing, [])).toEqual({ id: existing, note: null });
    expect(e.state.ops).toEqual([]);
  });
});
