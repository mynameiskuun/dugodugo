/**
 * 공유 저장 실행 (applyShare). 실제 대기열 병합 함수(enqueue)·스크린샷 쓰기(shot-writer)·IndexedDB 보관함(fake-indexeddb)으로 결과 상태를 단언한다.
 * 기대값: SHARE-02 "URL과 이미지가 함께 오면 하나의 아이템", SHOT-05 "스크린샷만 공유 → link=null 아이템",
 * PRD 12장 "11장 이상 → 앞 10장, '10장까지 저장돼요'", 2026-12-01 결정 "[기존 항목 열기]여도 이미지는 기존 항목에",
 * AUTH-03 "로그인 직후 업로드"(보관본은 한 번만 처리 — 중복 저장 금지).
 */
import 'fake-indexeddb/auto';

import { applyOps, applyShotOps, enqueue, type DisplayShot, type QueueOp } from '@/lib/offline-queue/queue';
import { addShotsWith, createShotItemWith, type ShotWriteDeps } from '@/features/shots/shot-writer';

import { applyShare, SHARE_IMAGES_FAILED, type ApplyDeps } from '../share-apply';
import { createShareInbox } from '../share-inbox.web';
import type { ShareInbox } from '../share-inbox-types';
import { parseShare } from '../share-intake';
import type { SavableIntake } from '../share-flow';

const U = 'user-a';
const BROKEN = 'broken';
let dbn = 0;

/** 서비스 워커(sw.js)와 같은 형식으로 보관함에 넣는다 */
async function putShared(dbName: string, id: string, images: string[], total = images.length) {
  const db: IDBDatabase = await new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('files');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const files = images.map((t) => ({ type: 'image/png', data: new TextEncoder().encode(t).buffer }));
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite');
    tx.objectStore('files').put({ createdAt: Date.now(), total, files }, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

function env(over: { inbox?: ShareInbox; currentShotsOf?: ApplyDeps['currentShotsOf']; cached?: DisplayShot[] } = {}) {
  const dbName = `share-apply-${dbn++}`;
  const state = { ops: [] as QueueOp[], stashCleared: 0, dbName };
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
    now: () => '2026-12-01T00:00:00.000Z',
    inProgress: new Set(),
  };
  const inbox = over.inbox ?? createShareInbox(dbName);
  const deps: ApplyDeps = {
    createItem: async (data) => {
      const id = `item${n++}`;
      state.ops = enqueue(state.ops, { opId: `c${id}`, kind: 'create', id, userId: U, at: '2026-12-01T00:00:00.000Z', data: { id, ...data } });
      return id;
    },
    createShotItem: (files) => createShotItemWith(writer, U, files),
    addShots: (itemId, files, current) => addShotsWith(writer, U, itemId, files, current),
    currentShotsOf: over.currentShotsOf ?? (async () => []),
    cachedShotsOf: (itemId) => (over.cached ?? []).filter((s) => s.item_id === itemId),
    inbox,
    clearStash: () => void state.stashCleared++,
  };
  const items = () => applyOps([], state.ops, U);
  const shots = () => applyShotOps([], state.ops, U);
  return { state, deps, items, shots, inbox };
}

const FILES = '0f8fad5b-d9cb-469f-a165-70867728950e';
const intakeOf = (params: Record<string, string>) => parseShare(params) as SavableIntake;
const shot = (itemId: string, i: number): DisplayShot => ({ id: `${itemId}-s${i}`, item_id: itemId, sort_order: i, storage_path: 'p', local: false });

describe('SHARE-02 공유 저장 (applyShare)', () => {
  it('링크 + 이미지 2장 → 아이템 하나에 스크린샷 2장, 보관분 삭제, 로그인 전 보관본 정리', async () => {
    const e = env();
    await putShared(e.state.dbName, FILES, ['a', 'b']);
    const r = await applyShare(e.deps, { type: 'create', clearStash: true }, intakeOf({ text: '성수 https://www.instagram.com/reel/A/', files: FILES }));
    expect(r).toEqual({ go: 'input', id: expect.any(String), note: null });
    expect(e.items()).toEqual([expect.objectContaining({ id: (r as { id: string }).id, url: 'https://www.instagram.com/reel/A/', memo: '성수', status: 'pending' })]);
    expect(e.shots().map((s) => s.item_id)).toEqual([(r as { id: string }).id, (r as { id: string }).id]);
    expect(await e.inbox.take(FILES)).toBeNull();
    expect(e.state.stashCleared).toBe(1);
  });

  it('SHOT-05: 이미지만 → 링크 없는 아이템, PRD 12장: 12장 공유면 10장 + "10장까지 저장돼요"', async () => {
    const e = env();
    await putShared(e.state.dbName, FILES, Array.from({ length: 10 }, (_, i) => `p${i}`), 12);
    const r = await applyShare(e.deps, { type: 'create', clearStash: false }, intakeOf({ files: FILES }));
    expect(r).toMatchObject({ go: 'input', note: 'shot_limit' });
    expect(e.items()).toEqual([expect.objectContaining({ url: null, memo: null, status: 'pending' })]);
    expect(e.shots()).toHaveLength(10);
  });

  it('SHOT-05: 한 장도 열지 못하면 아이템을 만들지 않고 실패 안내 (보관본도 정리 — 다시 처리하지 않음)', async () => {
    const e = env();
    await putShared(e.state.dbName, FILES, [BROKEN, BROKEN]);
    const r = await applyShare(e.deps, { type: 'create', clearStash: true }, intakeOf({ files: FILES }));
    expect(r).toEqual({ go: 'failed', message: SHARE_IMAGES_FAILED });
    expect(e.state.ops).toEqual([]);
    expect(e.state.stashCleared).toBe(1);
  });

  it('보관함을 읽지 못하면(IndexedDB 오류) 이미지만 공유는 실패 안내, 링크 공유는 아이템은 저장하고 안내 — 예외로 멈추지 않음', async () => {
    const broken: ShareInbox = {
      take: async () => {
        throw new Error('idb');
      },
      remove: async () => {},
    };
    const onlyImages = env({ inbox: broken });
    await expect(applyShare(onlyImages.deps, { type: 'create', clearStash: true }, intakeOf({ files: FILES }))).resolves.toEqual({
      go: 'failed',
      message: SHARE_IMAGES_FAILED,
    });
    expect(onlyImages.state.stashCleared).toBe(1);

    const withLink = env({ inbox: broken });
    const r = await applyShare(withLink.deps, { type: 'create', clearStash: true }, intakeOf({ url: 'https://youtu.be/dQw4w9WgXcQ', files: FILES }));
    expect(r).toMatchObject({ go: 'input', note: 'shot_failed' });
    expect(withLink.items()).toHaveLength(1);
    expect(withLink.state.stashCleared).toBe(1); // 아이템을 만든 직후 정리 → 다음 실행에서 중복 저장 없음
  });

  it('결정(2026-12-01): [기존 항목 열기]여도 이미지는 기존 항목에 붙인다 — 8장 + 5장 → 2장만, 안내', async () => {
    const existing = 'old-item';
    const e = env({ currentShotsOf: async (id) => Array.from({ length: 8 }, (_, i) => shot(id, i)) });
    await putShared(e.state.dbName, FILES, ['a', 'b', 'c', 'd', 'e']);
    const r = await applyShare(e.deps, { type: 'open', id: existing, clearStash: true }, intakeOf({ url: 'https://youtu.be/x', files: FILES }));
    expect(r).toEqual({ go: 'detail', id: existing, note: 'shot_limit' });
    expect(e.shots().map((s) => [s.item_id, s.sort_order])).toEqual([
      [existing, 8],
      [existing, 9],
    ]);
    expect(e.items()).toEqual([]); // 새 아이템은 만들지 않음
    expect(e.state.stashCleared).toBe(1);
  });

  it('[기존 항목 열기] + 오프라인(서버 장 목록을 못 읽음) → 화면 목록으로 10장 계산', async () => {
    const existing = 'old-item';
    const e = env({
      currentShotsOf: async () => {
        throw new Error('offline');
      },
      cached: Array.from({ length: 9 }, (_, i) => shot(existing, i)),
    });
    await putShared(e.state.dbName, FILES, ['a', 'b']);
    const r = await applyShare(e.deps, { type: 'open', id: existing, clearStash: false }, intakeOf({ url: 'https://youtu.be/x', files: FILES }));
    expect(r).toMatchObject({ go: 'detail', note: 'shot_limit' });
    expect(e.shots()).toHaveLength(1);
  });

  it('이미지 없는 텍스트 공유는 보관함을 건드리지 않는다', async () => {
    let touched = false;
    const e = env({ inbox: { take: async () => ((touched = true), null), remove: async () => {} } });
    const r = await applyShare(e.deps, { type: 'create', clearStash: false }, intakeOf({ text: '성수 카페 메모' }));
    expect(r).toMatchObject({ go: 'input', note: null });
    expect(touched).toBe(false);
    expect(e.items()).toEqual([expect.objectContaining({ url: null, memo: '성수 카페 메모' })]);
  });
});
