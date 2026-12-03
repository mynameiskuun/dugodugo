/**
 * 링크 추가 화면(app/items/new.tsx) 연결 — 고른 스크린샷이 실제로 저장 흐름에 넘어가는지.
 * 기대값: SHARE-02 "URL과 이미지가 함께 오면 하나의 아이템"(링크 추가 화면에도 같은 규칙), SHOT-01 "0~10장, 삭제는 즉시 반영·실행 취소 토스트 5초",
 * SHARE-09 [그래도 저장]·[기존 항목 열기] + 2026-12-01 결정 "[기존 항목 열기]여도 이미지는 기존 항목에".
 * 서버·대기열 경계(items-api·shots-api)는 메모리 구현으로 바꾸고, 저장된 결과(아이템·장)와 이동한 화면을 단언한다.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { DisplayShot } from '@/lib/offline-queue/queue';

type SavedItem = { id: string; url: string; title: string | null };
type SavedShot = { itemId: string; file: string };
const mockStore = {
  items: [] as SavedItem[],
  shots: [] as SavedShot[],
  existing: [] as DisplayShot[],
  duplicateOf: null as string | null,
  nextFiles: [] as Blob[],
  failNames: [] as string[],
  nav: [] as string[],
};
let mockSeq = 0;

jest.mock('@/features/auth/session', () => ({
  useSession: (sel: (s: { session: { user: { id: string } } }) => unknown) => sel({ session: { user: { id: 'u1' } } }),
}));
jest.mock('@/features/items/items-api', () => ({
  useCategories: () => ({ data: [] }),
  useItems: () => ({ items: [] }),
  findExistingItem: async () => mockStore.duplicateOf,
  createItem: async (_u: string, data: { url: string; title: string | null }) => {
    const id = `new${mockSeq++}`;
    mockStore.items.push({ id, url: data.url, title: data.title });
    return id;
  },
}));
jest.mock('@/features/shots/shots-api', () => ({
  useShots: () => [],
  shotsOf: () => [],
  currentShotsOf: async () => mockStore.existing,
  addShots: async (_u: string, itemId: string, files: Blob[], current: DisplayShot[]) => {
    let added = 0;
    let failed = 0;
    for (const f of files.slice(0, 10 - current.length)) {
      const name = await f.text();
      if (mockStore.failNames.includes(name)) {
        failed += 1;
      } else {
        mockStore.shots.push({ itemId, file: name });
        added += 1;
      }
    }
    return { added, failed, skipped: Math.max(0, files.length - (10 - current.length)) };
  },
}));
jest.mock('@/features/shots/components/shot-picker', () => ({
  useShotPicker: (onFiles: (files: Blob[]) => void) => ({ supported: true, open: () => onFiles(mockStore.nextFiles), element: null }),
}));
jest.mock('expo-router', () => ({
  router: {
    canGoBack: () => true,
    back: () => mockStore.nav.push('back'),
    replace: (to: { pathname: string; params?: Record<string, string> } | string) =>
      mockStore.nav.push(typeof to === 'string' ? to : `${to.pathname}?${new URLSearchParams(to.params).toString()}`),
  },
}));

// eslint-disable-next-line import/first
import NewItemScreen from '@/app/items/new';

const blob = (name: string) => new Blob([name], { type: 'image/png' });
const LINK = 'https://www.youtube.com/watch?v=draftShots1';

async function fillAndPick(files: string[]) {
  await render(<NewItemScreen />);
  await fireEvent.changeText(screen.getByLabelText('링크'), LINK);
  await fireEvent.changeText(screen.getByLabelText('제목'), '초안 확인');
  mockStore.nextFiles = files.map(blob);
  await fireEvent.press(screen.getByRole('button', { name: '스크린샷 추가' }));
}
const save = () => fireEvent.press(screen.getByRole('button', { name: '저장' }));

beforeEach(() => {
  mockStore.items = [];
  mockStore.shots = [];
  mockStore.existing = [];
  mockStore.duplicateOf = null;
  mockStore.failNames = [];
  mockStore.nav = [];
  mockSeq = 0;
});

describe('SHARE-02·SHOT-01 링크 추가 + 스크린샷', () => {
  it('링크 + 2장 → 링크 아이템 하나에 고른 순서대로 2장, 이전 화면으로', async () => {
    await fillAndPick(['a', 'b']);
    expect(screen.getByLabelText('스크린샷 2장, 최대 10장')).toBeOnTheScreen();
    await act(async () => save());
    expect(mockStore.items).toEqual([{ id: 'new0', url: LINK, title: '초안 확인' }]);
    expect(mockStore.shots).toEqual([
      { itemId: 'new0', file: 'a' },
      { itemId: 'new0', file: 'b' },
    ]);
    expect(mockStore.nav).toEqual(['back']);
  });

  it('SHOT-01: × 삭제는 바로 숨기고 실행 취소 토스트 — 그 상태로 저장하면 지운 장은 저장하지 않는다', async () => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate'] });
    try {
      await fillAndPick(['a', 'b']);
      await fireEvent.press(screen.getByRole('button', { name: '스크린샷 1 삭제' }));
      expect(screen.getByLabelText('스크린샷 1장, 최대 10장')).toBeOnTheScreen();
      expect(screen.getByText('스크린샷을 지웠어요')).toBeOnTheScreen();
      await act(async () => save());
      expect(mockStore.shots).toEqual([{ itemId: 'new0', file: 'b' }]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('SHOT-01: [실행 취소]하면 지운 장이 돌아와 함께 저장된다, 5초가 지나면 토스트가 사라진다', async () => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate'] });
    try {
      await fillAndPick(['a', 'b']);
      await fireEvent.press(screen.getByRole('button', { name: '스크린샷 1 삭제' }));
      await fireEvent.press(screen.getByRole('button', { name: '실행 취소' }));
      expect(screen.getByLabelText('스크린샷 2장, 최대 10장')).toBeOnTheScreen();

      await fireEvent.press(screen.getByRole('button', { name: '스크린샷 2 삭제' }));
      await act(async () => jest.advanceTimersByTime(5_000));
      expect(screen.queryByText('스크린샷을 지웠어요')).toBeNull();
      await act(async () => save());
      expect(mockStore.shots).toEqual([{ itemId: 'new0', file: 'a' }]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('스크린샷 없이 저장하면 아이템만', async () => {
    await render(<NewItemScreen />);
    await fireEvent.changeText(screen.getByLabelText('링크'), LINK);
    await act(async () => save());
    expect(mockStore.items).toHaveLength(1);
    expect(mockStore.shots).toEqual([]);
  });

  it('열지 못한 장이 있으면 상세 화면으로 가서 "열지 못한 이미지가 있어요" 안내(note)', async () => {
    mockStore.failNames = ['broken'];
    await fillAndPick(['a', 'broken']);
    await act(async () => save());
    expect(mockStore.shots).toEqual([{ itemId: 'new0', file: 'a' }]);
    expect(mockStore.nav).toEqual(['/items/[id]?id=new0&note=shot_failed']);
  });
});

describe('SHARE-09 같은 링크가 있을 때 + 고른 스크린샷', () => {
  it('결정(2026-12-01): [기존 항목 열기] → 새 아이템 없이 고른 장은 기존 항목에 이어서, 상세로', async () => {
    mockStore.duplicateOf = 'old';
    mockStore.existing = [{ id: 's0', item_id: 'old', sort_order: 0, storage_path: 'p', local: false }];
    await fillAndPick(['a', 'b']);
    await act(async () => save());
    await act(async () => fireEvent.press(screen.getByRole('button', { name: '기존 항목 열기' })));
    expect(mockStore.items).toEqual([]);
    expect(mockStore.shots).toEqual([
      { itemId: 'old', file: 'a' },
      { itemId: 'old', file: 'b' },
    ]);
    expect(mockStore.nav).toEqual(['/items/[id]?id=old']);
  });

  it('[그래도 저장] → 새 아이템에 고른 장', async () => {
    mockStore.duplicateOf = 'old';
    await fillAndPick(['a']);
    await act(async () => save());
    await act(async () => fireEvent.press(screen.getByRole('button', { name: '그래도 저장' })));
    expect(mockStore.items).toEqual([{ id: 'new0', url: LINK, title: '초안 확인' }]);
    expect(mockStore.shots).toEqual([{ itemId: 'new0', file: 'a' }]);
  });
});
