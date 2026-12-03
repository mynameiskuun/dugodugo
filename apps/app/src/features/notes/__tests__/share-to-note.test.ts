/**
 * NOTE-05 (1) "공유 시트 저장 위치로 노트 선택" — 공유로 받은 항목을 보관함에 저장하면서 고른 노트에 복사본으로 담는다.
 * 원본이 서버에 있어야 담을 수 있으므로(RLS) 대기열 업로드를 기다린다. 대기열은 실제 zustand 저장소로 흉내 낸다.
 */
import { createStore } from 'zustand/vanilla';

import type { QueueOp } from '@/lib/offline-queue/queue';

import { NoteActionError } from '../notes-request';
import { addSharedToNoteWith } from '../share-to-note';
import { waitShotsUploaded, waitUploaded } from '../wait-uploaded';

// 앱 클라이언트 모듈은 환경변수를 요구한다 — 이 테스트는 주입판만 쓰므로 빈 값으로
jest.mock('@/lib/supabase/client', () => ({ supabase: {} }));

const create = (id: string): QueueOp =>
  ({ opId: `c-${id}`, kind: 'create', id, userId: 'u1', at: '2026-12-01T00:00:00Z', data: { id, url: null, url_raw: null, platform: null, is_closed: false, title: null, category_id: null, memo: null } }) as QueueOp;
type Source = { id: string; title: string; url: string | null; platform: string | null; category_name: string | null };
const src: Source = { id: 'item1', title: '흑돼지 맛집', url: 'https://youtu.be/x', platform: 'youtube', category_name: '맛집' };

// 2026-12-03 노트 스크린샷: 공유로 받은 이미지가 올라가야 노트에 복사된다 — 아이템 생성과 별개로 스크린샷 작업을 기다린다
describe('스크린샷 업로드 대기 (waitShotsUploaded)', () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate'] }));
  afterEach(() => jest.useRealTimers());
  const shot = (id: string): QueueOp => ({ opId: `s-${id}`, kind: 'shot_add', id, userId: 'u1', at: '', data: { shotId: 's1', sortOrder: 0 } });

  it('그 아이템의 스크린샷 작업이 다 빠지면 true (생성 작업만 남은 건 상관없음)', async () => {
    const store = createStore(() => ({ ops: [shot('item1'), shot('other')] }));
    const p = waitShotsUploaded(store, 'item1', 10_000);
    store.setState({ ops: [shot('other')] });
    await expect(p).resolves.toBe(true);
  });

  it('제한 시간 안에 못 올라가면 false (그래도 담기는 진행)', async () => {
    const store = createStore(() => ({ ops: [shot('item1')] }));
    const p = waitShotsUploaded(store, 'item1', 10_000);
    jest.advanceTimersByTime(10_000);
    await expect(p).resolves.toBe(false);
  });
});

describe('업로드 대기 (waitUploaded)', () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate'] }));
  afterEach(() => jest.useRealTimers());

  it('이미 업로드됐으면 바로 true', async () => {
    const store = createStore(() => ({ ops: [] as QueueOp[] }));
    await expect(waitUploaded(store, 'item1', 1000)).resolves.toBe(true);
  });

  it('생성 작업이 대기열에서 빠지면 true (다른 아이템의 작업은 상관없음)', async () => {
    const store = createStore(() => ({ ops: [create('item1'), create('other')] }));
    const p = waitUploaded(store, 'item1', 10_000);
    store.setState({ ops: [create('other')] });
    await expect(p).resolves.toBe(true);
  });

  it('제한 시간 안에 안 빠지면(오프라인) false', async () => {
    const store = createStore(() => ({ ops: [create('item1')] }));
    const p = waitUploaded(store, 'item1', 10_000);
    jest.advanceTimersByTime(9_999);
    store.setState({ ops: [create('item1')] });
    jest.advanceTimersByTime(1);
    await expect(p).resolves.toBe(false);
  });
});

describe('NOTE-05 (1) 공유하면서 노트에 담기', () => {
  it('업로드되면 고른 노트에 복사본으로 담는다', async () => {
    const added: [string, Source][] = [];
    const err = await addSharedToNoteWith({ waitUploaded: async () => true, add: async (n, s) => void added.push([n, s]) }, 'note1', src);
    expect(err).toBeNull();
    expect(added).toEqual([['note1', src]]);
  });

  it('업로드가 안 끝나면 담지 않고 not_uploaded ("업로드가 끝난 뒤 담을 수 있어요")', async () => {
    const added: string[] = [];
    expect(await addSharedToNoteWith({ waitUploaded: async () => false, add: async (n) => void added.push(n) }, 'note1', src)).toBe('not_uploaded');
    expect(added).toEqual([]);
  });

  it('서버가 거부한 이유를 그대로 (이미 담긴 항목·항목 300개)', async () => {
    for (const reason of ['duplicate_item', 'items_full'] as const) {
      const add = async () => {
        throw new NoteActionError(reason);
      };
      expect(await addSharedToNoteWith({ waitUploaded: async () => true, add }, 'note1', src)).toBe(reason);
    }
  });
});
