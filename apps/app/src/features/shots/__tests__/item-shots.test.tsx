/**
 * SHOT-01 화면 연결: "삭제는 즉시 반영, 실행 취소 토스트 5초", "0~10장".
 * shots-api(서버·대기열 경계)는 메모리 구현으로 바꾸고, 화면 상태와 확정된 삭제 결과를 단언한다.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { DisplayShot } from '@/lib/offline-queue/queue';

import { ItemCard } from '@/features/items/components/item-card';
import type { Item } from '@/features/items/types';

const mockStore: { shots: DisplayShot[]; deleted: string[] } = { shots: [], deleted: [] };

jest.mock('../shots-api', () => ({
  useShots: () => mockStore.shots,
  shotsOf: (all: DisplayShot[], itemId: string) => all.filter((s) => s.item_id === itemId),
  useShotUris: () => ({}),
  addShots: async () => ({ added: 0, failed: 0, skipped: 0 }),
  deleteShot: async (_u: string, _i: string, id: string) => {
    mockStore.deleted.push(id);
    mockStore.shots = mockStore.shots.filter((s) => s.id !== id);
  },
}));

jest.mock('expo-router', () => ({ Link: ({ children }: { children: React.ReactNode }) => children }));

// eslint-disable-next-line import/first
import { ItemShots } from '../components/item-shots';

const shot = (id: string, i: number): DisplayShot => ({ id, item_id: 'item', sort_order: i, storage_path: `u/item/${id}.jpg`, local: false });

beforeEach(() => {
  mockStore.shots = [shot('a', 0), shot('b', 1)];
  mockStore.deleted = [];
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

describe('SHOT-01 스크린샷 영역 (ItemShots)', () => {
  it('× 누르면 그 장이 바로 사라지고 토스트가 뜨며, 5초 뒤 실제로 지운다', async () => {
    await render(<ItemShots userId="u" itemId="item" />);
    expect(screen.getByLabelText('스크린샷 2장, 최대 10장')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: '스크린샷 1 삭제' }));
    expect(screen.getByLabelText('스크린샷 1장, 최대 10장')).toBeOnTheScreen();
    expect(screen.getByText('스크린샷을 지웠어요')).toBeOnTheScreen();
    expect(mockStore.deleted).toEqual([]);
    await act(async () => jest.advanceTimersByTime(5_000));
    expect(mockStore.deleted).toEqual(['a']);
    expect(screen.queryByText('스크린샷을 지웠어요')).toBeNull();
  });

  it('[실행 취소]하면 다시 보이고 지우지 않는다', async () => {
    await render(<ItemShots userId="u" itemId="item" />);
    await fireEvent.press(screen.getByRole('button', { name: '스크린샷 2 삭제' }));
    await fireEvent.press(screen.getByRole('button', { name: '실행 취소' }));
    expect(screen.getByLabelText('스크린샷 2장, 최대 10장')).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTime(10_000));
    expect(mockStore.deleted).toEqual([]);
  });

  it('다른 아이템의 장은 보이지 않는다', async () => {
    mockStore.shots = [shot('a', 0), { ...shot('x', 0), item_id: 'other' }];
    await render(<ItemShots userId="u" itemId="item" />);
    expect(screen.getByLabelText('스크린샷 1장, 최대 10장')).toBeOnTheScreen();
  });
});

describe('PREVIEW-05 ① 보관함 카드에 첫 스크린샷 연결', () => {
  const item: Item = {
    id: 'i',
    url: 'https://www.youtube.com/watch?v=a',
    url_raw: null,
    platform: 'youtube',
    is_closed: false,
    title: '제목',
    category_id: null,
    memo: null,
    is_done: false,
    done_at: null,
    status: 'ready',
    created_at: '2026-12-01T00:00:00Z',
    og_image_url: 'https://i.ytimg.com/og.jpg',
    og_title_suggestion: null,
  };

  it('첫 스크린샷이 있으면 og 이미지 대신 스크린샷을 그린다', async () => {
    jest.useRealTimers();
    await render(<ItemCard item={item} categoryName={null} firstShotUri="blob:http://localhost/abc" />);
    const img = screen.getByTestId('thumbnail-image', { includeHiddenElements: true });
    expect(JSON.stringify(img.props.source)).toContain('blob:http://localhost/abc');
  });
});
